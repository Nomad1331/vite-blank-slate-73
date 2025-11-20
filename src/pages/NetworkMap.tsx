import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { ReactFlow, Background, Controls, MiniMap, Node, Edge, NodeTypes, useNodesState, useEdgesState } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Button } from "@/components/ui/button";
import { Network, Plus, List, LogOut, User, Loader2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useTheories } from "@/hooks/useTheories";
import { supabase } from "@/integrations/supabase/client";
import TheoryNode, { TheoryNodeData } from "@/components/TheoryNode";
import ClaimNode, { ClaimNodeData } from "@/components/ClaimNode";
import { forceSimulation, forceLink, forceManyBody, forceCenter, forceCollide } from "d3-force";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

// Define nodeTypes outside component to prevent recreation
const nodeTypes: NodeTypes = {
  theory: TheoryNode,
  claim: ClaimNode,
};

const NetworkMap = () => {
  const navigate = useNavigate();
  const { signOut, user } = useAuth();
  const { data: theories, isLoading } = useTheories();
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set());
  const [theoryClaims, setTheoryClaims] = useState<Record<string, string[]>>({});
  const [connections, setConnections] = useState<any[]>([]);
  const simulationRef = useRef<any>(null);

  // Fetch connections for all theories
  useEffect(() => {
    const fetchConnections = async () => {
      const { data } = await supabase
        .from("theory_connections")
        .select("*");
      
      if (data) {
        setConnections(data);
      }
    };
    
    if (theories && theories.length > 0) {
      fetchConnections();
    }
  }, [theories]);

  // Fetch claims for a theory
  const fetchClaims = useCallback(async (theoryId: string) => {
    if (theoryClaims[theoryId]) return;
    
    const { data } = await supabase
      .from("theory_claims")
      .select("claim_text")
      .eq("theory_id", theoryId)
      .order("claim_order");
    
    if (data) {
      setTheoryClaims(prev => ({
        ...prev,
        [theoryId]: data.map(c => c.claim_text),
      }));
    }
  }, [theoryClaims]);

  // Toggle node expansion
  const toggleNode = useCallback(async (nodeId: string) => {
    setExpandedNodes(prev => {
      const newSet = new Set(prev);
      if (newSet.has(nodeId)) {
        newSet.delete(nodeId);
      } else {
        newSet.add(nodeId);
        fetchClaims(nodeId);
      }
      return newSet;
    });
  }, [fetchClaims]);

  // Nodes state (draggable)
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  // Initialize or sync nodes when theories change using d3-force
  useEffect(() => {
    if (!theories) return;

    const centerX = 400;
    const centerY = 300;
    const existingPositions = new Map(nodes.map(n => [n.id, n.position]));

    const nextNodes: Node[] = theories.map((theory, index) => {
      const pos = existingPositions.get(theory.id) || {
        x: centerX + (Math.random() - 0.5) * 200,
        y: centerY + (Math.random() - 0.5) * 200,
      };
      const isExpanded = expandedNodes.has(theory.id);

      return {
        id: theory.id,
        data: {
          label: theory.title,
          connectionCount: theory.connection_count || 0,
          claims: theoryClaims[theory.id] || [],
          isExpanded,
          onToggle: () => toggleNode(theory.id),
          id: theory.id,
        } as TheoryNodeData,
        position: pos,
        type: "theory",
        draggable: true,
      } as Node;
    });

    // Add claim nodes for expanded theories
    theories.forEach((theory) => {
      if (expandedNodes.has(theory.id) && theoryClaims[theory.id]) {
        const claims = theoryClaims[theory.id];
        const parentPos = existingPositions.get(theory.id) || { x: centerX, y: centerY };
        
        claims.forEach((claim, idx) => {
          const claimId = `${theory.id}-claim-${idx}`;
          const angle = (idx / claims.length) * 2 * Math.PI - Math.PI / 2;
          const pos = existingPositions.get(claimId) || {
            x: parentPos.x + 300 * Math.cos(angle),
            y: parentPos.y + 300 * Math.sin(angle),
          };

          nextNodes.push({
            id: claimId,
            data: {
              label: claim,
              parentId: theory.id,
            } as ClaimNodeData,
            position: pos,
            type: "claim",
            draggable: true,
          } as Node);
        });
      }
    });

    // Stop previous simulation if exists
    if (simulationRef.current) {
      simulationRef.current.stop();
    }

    // Create simulation nodes with positions
    const simNodes = nextNodes.map(n => ({
      id: n.id,
      x: n.position.x,
      y: n.position.y,
      type: n.type,
      vx: 0,
      vy: 0,
    }));

    // Create links for claims to their parent theories
    const simLinks: any[] = [];
    theories.forEach((theory) => {
      if (expandedNodes.has(theory.id) && theoryClaims[theory.id]) {
        theoryClaims[theory.id].forEach((_, idx) => {
          const claimId = `${theory.id}-claim-${idx}`;
          simLinks.push({
            source: theory.id,
            target: claimId,
          });
        });
      }
    });

    // Add connection links
    connections.forEach((conn: any) => {
      const theoryIds = new Set(theories.map(t => t.id));
      if (theoryIds.has(conn.theory_a_id) && theoryIds.has(conn.theory_b_id)) {
        simLinks.push({
          source: conn.theory_a_id,
          target: conn.theory_b_id,
        });
      }
    });

    // Create force simulation
    const simulation = forceSimulation(simNodes)
      .force("link", forceLink(simLinks)
        .id((d: any) => d.id)
        .distance((link: any) => {
          // Shorter distance for claim-theory links, longer for theory-theory
          const sourceNode = simNodes.find(n => n.id === (typeof link.source === 'object' ? link.source.id : link.source));
          const targetNode = simNodes.find(n => n.id === (typeof link.target === 'object' ? link.target.id : link.target));
          if (sourceNode?.type === 'theory' && targetNode?.type === 'claim') return 300;
          if (sourceNode?.type === 'claim' && targetNode?.type === 'theory') return 300;
          return 200;
        })
        .strength(0.3)
      )
      .force("charge", forceManyBody()
        .strength((d: any) => d.type === 'theory' ? -800 : -400)
      )
      .force("center", forceCenter(centerX, centerY).strength(0.05))
      .force("collision", forceCollide()
        .radius((d: any) => d.type === 'theory' ? 180 : 110)
        .strength(0.9)
      )
      .alphaDecay(0.02)
      .velocityDecay(0.4);

    // Update node positions on each tick
    simulation.on("tick", () => {
      const updatedNodes = nextNodes.map(node => {
        const simNode = simNodes.find(n => n.id === node.id);
        if (simNode) {
          return {
            ...node,
            position: { x: simNode.x!, y: simNode.y! },
          };
        }
        return node;
      });
      setNodes(updatedNodes);
    });

    simulationRef.current = simulation;

    // Cleanup on unmount
    return () => {
      simulation.stop();
    };
  }, [theories, expandedNodes, theoryClaims, connections]);


  // Sync edges from connections and add claim edges
  useEffect(() => {
    if (!theories || !connections) {
      setEdges([]);
      return;
    }
    const theoryIds = new Set(theories.map(t => t.id));
    const nextEdges: Edge[] = connections
      .filter((conn: any) => theoryIds.has(conn.theory_a_id) && theoryIds.has(conn.theory_b_id))
      .map((conn: any) => {
        const strength = conn.connection_strength / 100;
        return {
          id: conn.id,
          source: conn.theory_a_id,
          target: conn.theory_b_id,
          type: "smoothstep",
          style: {
            stroke: `hsl(var(--primary))`,
            strokeWidth: 1 + strength * 3,
            opacity: 0.3 + strength * 0.5,
          },
        } as Edge;
      });

    // Add edges from theories to their claims
    theories.forEach((theory) => {
      if (expandedNodes.has(theory.id) && theoryClaims[theory.id]) {
        theoryClaims[theory.id].forEach((_, idx) => {
          const claimId = `${theory.id}-claim-${idx}`;
          nextEdges.push({
            id: `edge-${claimId}`,
            source: theory.id,
            target: claimId,
            type: "smoothstep",
            style: {
              stroke: `hsl(var(--primary) / 0.4)`,
              strokeWidth: 1.5,
              strokeDasharray: "5,5",
            },
          } as Edge);
        });
      }
    });

    setEdges(nextEdges);
  }, [connections, theories, expandedNodes, theoryClaims, setEdges]);

  return (
    <div className="h-screen w-full bg-background flex flex-col">
      {/* Header */}
      <header className="border-b border-border bg-card/50 backdrop-blur-sm">
        <div className="container mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-primary/10 border border-primary/20">
              <Network className="h-6 w-6 text-primary" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-foreground">Conspiracy Network</h1>
              <p className="text-sm text-muted-foreground">Connect the dots</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("/archive")}
              className="border-border hover:bg-secondary"
            >
              <List className="h-4 w-4 mr-2" />
              Archive
            </Button>
            <Button
              size="sm"
              onClick={() => navigate("/add")}
              className="bg-primary hover:bg-primary/90 text-primary-foreground shadow-glow"
            >
              <Plus className="h-4 w-4 mr-2" />
              Add Theory
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="border-border">
                  <User className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="bg-card border-border">
                <DropdownMenuItem disabled className="text-muted-foreground text-xs">
                  {user?.email}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate("/settings")}>
                  Settings
                </DropdownMenuItem>
                <DropdownMenuItem onClick={signOut}>
                  <LogOut className="h-4 w-4 mr-2" />
                  Sign Out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      {/* Network Visualization */}
      <div className="flex-1 relative">
        {isLoading ? (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="text-center">
              <Loader2 className="h-12 w-12 animate-spin text-primary mx-auto mb-4" />
              <p className="text-muted-foreground">Loading your network...</p>
            </div>
          </div>
        ) : nodes.length === 0 ? (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="text-center max-w-md px-6">
              <div className="mb-6 relative">
                <div className="absolute inset-0 bg-gradient-glow opacity-50 animate-pulse-glow" />
                <Network className="h-24 w-24 text-primary mx-auto relative" />
              </div>
              <h2 className="text-2xl font-bold text-foreground mb-3">
                Your Investigation Board Awaits
              </h2>
              <p className="text-muted-foreground mb-6">
                Start adding conspiracy theories to see the connections emerge. Each theory becomes a node in your personal knowledge network.
              </p>
              <Button
                onClick={() => navigate("/add")}
                className="bg-primary hover:bg-primary/90 text-primary-foreground shadow-glow"
              >
                <Plus className="h-4 w-4 mr-2" />
                Add Your First Theory
              </Button>
            </div>
          </div>
        ) : (
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            nodesDraggable={true}
            nodesConnectable={false}
            elementsSelectable={true}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            fitView
            className="bg-background"
            defaultEdgeOptions={{
              type: 'smoothstep',
            }}
          >
            <Background color="hsl(var(--border))" gap={16} />
            <Controls className="bg-card border-border" />
            <MiniMap
              className="bg-card border border-border"
              nodeColor="hsl(var(--primary))"
            />
          </ReactFlow>
        )}
      </div>
    </div>
  );
};

export default NetworkMap;
