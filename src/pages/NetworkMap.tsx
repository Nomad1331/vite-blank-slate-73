import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { ReactFlow, Background, Controls, MiniMap, Node, Edge, NodeTypes, useNodesState, useEdgesState, OnNodeDrag } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Network, Plus, List, LogOut, User, Loader2, Search, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useTheories } from "@/hooks/useTheories";
import { supabase } from "@/integrations/supabase/client";
import TheoryNode, { TheoryNodeData } from "@/components/TheoryNode";
import ClaimNode, { ClaimNodeData } from "@/components/ClaimNode";
import { resolveNodeCollisionsSmartly } from "@/lib/collisionDetection";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

// Color palette for theories - distinct, accessible colors
const COLOR_PALETTE = [
  "220 70% 55%",  // Blue
  "142 70% 45%",  // Green
  "280 65% 60%",  // Purple
  "25 95% 53%",   // Orange
  "340 75% 55%",  // Pink
  "180 60% 45%",  // Cyan
  "45 93% 47%",   // Yellow
  "0 70% 50%",    // Red
  "160 60% 45%",  // Teal
  "270 60% 55%",  // Violet
];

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
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const previousTheoryPositions = useRef<Map<string, { x: number; y: number }>>(new Map());
  const [isCreatingConnection, setIsCreatingConnection] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [showSearch, setShowSearch] = useState(false);

  // Get color for a theory based on its index
  const getTheoryColor = useCallback((theoryId: string) => {
    if (!theories) return COLOR_PALETTE[0];
    const index = theories.findIndex(t => t.id === theoryId);
    return COLOR_PALETTE[index % COLOR_PALETTE.length];
  }, [theories]);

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

  // Auto-expand parent nodes when searching for claims
  useEffect(() => {
    if (!searchQuery || !theories) return;
    
    theories.forEach(theory => {
      if (theoryClaims[theory.id]) {
        const hasMatchingClaim = theoryClaims[theory.id].some(
          claim => claim.toLowerCase().includes(searchQuery.toLowerCase())
        );
        if (hasMatchingClaim && !expandedNodes.has(theory.id)) {
          setExpandedNodes(prev => new Set([...prev, theory.id]));
        }
      }
    });
  }, [searchQuery, theories, theoryClaims]);

  // Nodes state (draggable)
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  // Handle parent-child dragging
  const handleNodeDrag: OnNodeDrag = useCallback((event, node) => {
    // Only handle theory nodes (parents)
    if (node.type !== 'theory') return;

    const previousPos = previousTheoryPositions.current.get(node.id);
    if (!previousPos) return;

    const deltaX = node.position.x - previousPos.x;
    const deltaY = node.position.y - previousPos.y;

    // Update all claim nodes belonging to this theory
    setNodes((nds) =>
      nds.map((n) => {
        // Check if this is a claim node belonging to the dragged theory
        if (n.type === 'claim' && n.id.startsWith(`${node.id}-claim-`)) {
          return {
            ...n,
            position: {
              x: n.position.x + deltaX,
              y: n.position.y + deltaY,
            },
          };
        }
        return n;
      })
    );

    // Update the previous position
    previousTheoryPositions.current.set(node.id, { x: node.position.x, y: node.position.y });
  }, [setNodes]);

  const handleNodeDragStart: OnNodeDrag = useCallback((event, node) => {
    // Track initial position when drag starts
    if (node.type === 'theory') {
      previousTheoryPositions.current.set(node.id, { x: node.position.x, y: node.position.y });
    }
  }, []);

  // Handle new connections created by dragging
  const handleConnect = useCallback(async (params: any) => {
    // Only allow connections between theory nodes (not claims)
    const sourceNode = nodes.find(n => n.id === params.source);
    const targetNode = nodes.find(n => n.id === params.target);
    
    if (!sourceNode || !targetNode || sourceNode.type !== 'theory' || targetNode.type !== 'theory') {
      return;
    }

    // Don't create duplicate connections
    const existingConnection = connections.find(
      (conn: any) => 
        (conn.theory_a_id === params.source && conn.theory_b_id === params.target) ||
        (conn.theory_a_id === params.target && conn.theory_b_id === params.source)
    );

    if (existingConnection) {
      return;
    }

    setIsCreatingConnection(true);

    try {
      // Create the connection in the database
      const { data, error } = await supabase
        .from("theory_connections")
        .insert({
          theory_a_id: params.source,
          theory_b_id: params.target,
          connection_strength: 50, // Default strength
          connection_type: "user_created",
          user_id: user?.id,
        })
        .select()
        .single();

      if (error) throw error;

      if (data) {
        // Update local connections state
        setConnections(prev => [...prev, data]);
      }
    } catch (error) {
      console.error('Error creating connection:', error);
    } finally {
      setIsCreatingConnection(false);
    }
  }, [nodes, connections, user]);

  // Initialize or sync nodes when theories change (preserve positions)
  useEffect(() => {
    if (!theories) return;

    const radius = 300;
    const centerX = 400;
    const centerY = 300;
    const existingPositions = new Map(nodes.map(n => [n.id, n.position]));

    const nextNodes: Node[] = theories.map((theory, index) => {
      const angle = (index / Math.max(theories.length, 1)) * 2 * Math.PI;
      const pos = existingPositions.get(theory.id) || {
        x: centerX + radius * Math.cos(angle),
        y: centerY + radius * Math.sin(angle),
      };
      const isExpanded = expandedNodes.has(theory.id);
      const theoryColor = getTheoryColor(theory.id);
      
      // Check if theory or any of its claims match search
      const theoryMatches = searchQuery ? theory.title.toLowerCase().includes(searchQuery.toLowerCase()) : false;
      const claimMatches = searchQuery && theoryClaims[theory.id] 
        ? theoryClaims[theory.id].some(claim => claim.toLowerCase().includes(searchQuery.toLowerCase()))
        : false;

      return {
        id: theory.id,
        data: {
          label: theory.title,
          connectionCount: theory.connection_count || 0,
          claims: theoryClaims[theory.id] || [],
          isExpanded,
          onToggle: () => toggleNode(theory.id),
          id: theory.id,
          color: theoryColor,
          isHovered: hoveredNodeId === theory.id || theoryMatches || claimMatches,
          onHover: (hovered: boolean) => setHoveredNodeId(hovered ? theory.id : null),
        } as TheoryNodeData,
        position: pos,
        type: "theory",
        draggable: true,
        hidden: searchQuery ? !(theoryMatches || claimMatches) : false,
      } as Node;
    });

    // Add claim nodes for expanded theories
    theories.forEach((theory) => {
      if (expandedNodes.has(theory.id) && theoryClaims[theory.id]) {
        const claims = theoryClaims[theory.id];
        const parentPos = existingPositions.get(theory.id) || { x: centerX, y: centerY };
        
        // Dynamic radius based on number of claims to prevent overlaps
        // More claims = larger radius to maintain spacing
        const baseRadius = 350;
        const claimRadius = Math.max(baseRadius, claims.length * 70);
        
        claims.forEach((claim, idx) => {
          const claimId = `${theory.id}-claim-${idx}`;
          const angle = (idx / claims.length) * 2 * Math.PI - Math.PI / 2;
          const pos = existingPositions.get(claimId) || {
            x: parentPos.x + claimRadius * Math.cos(angle),
            y: parentPos.y + claimRadius * Math.sin(angle),
          };
          const theoryColor = getTheoryColor(theory.id);
          const matchesSearch = searchQuery ? claim.toLowerCase().includes(searchQuery.toLowerCase()) : false;

          nextNodes.push({
            id: claimId,
            data: {
              label: claim,
              parentId: theory.id,
              color: theoryColor,
              isHovered: hoveredNodeId === claimId || hoveredNodeId === theory.id || matchesSearch,
              onHover: (hovered: boolean) => setHoveredNodeId(hovered ? theory.id : null),
            } as ClaimNodeData,
            position: pos,
            type: "claim",
            draggable: true,
            hidden: searchQuery ? !matchesSearch : false,
          } as Node);
        });
      }
    });

    // Apply collision detection to prevent overlaps
    const nodesWithoutCollisions = resolveNodeCollisionsSmartly(nextNodes, 25);
    
    // Ensure all nodes have proper initialization
    const initializedNodes = nodesWithoutCollisions.map(node => ({
      ...node,
      draggable: node.draggable !== false,
      selectable: true,
      connectable: node.type === 'theory',
    }));
    
    setNodes(initializedNodes);

    // Update previous positions for all theory nodes
    theories.forEach((theory) => {
      const node = initializedNodes.find(n => n.id === theory.id);
      if (node) {
        previousTheoryPositions.current.set(theory.id, { x: node.position.x, y: node.position.y });
      }
    });
  }, [theories, expandedNodes, theoryClaims, searchQuery, hoveredNodeId, getTheoryColor, toggleNode]);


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
        const theoryColor = getTheoryColor(theory.id);
        const isHighlighted = hoveredNodeId === theory.id || 
          theoryClaims[theory.id].some((_, idx) => hoveredNodeId === `${theory.id}-claim-${idx}`);
        
        theoryClaims[theory.id].forEach((_, idx) => {
          const claimId = `${theory.id}-claim-${idx}`;
          nextEdges.push({
            id: `edge-${claimId}`,
            source: theory.id,
            target: claimId,
            type: "smoothstep",
            style: {
              stroke: `hsl(${theoryColor} / ${isHighlighted ? 0.8 : 0.4})`,
              strokeWidth: isHighlighted ? 3 : 2,
              strokeDasharray: "5,5",
            },
          } as Edge);
        });
      }
    });

    setEdges(nextEdges);
  }, [connections, theories, expandedNodes, theoryClaims, setEdges, hoveredNodeId, getTheoryColor]);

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
            nodesConnectable={true}
            elementsSelectable={true}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeDrag={handleNodeDrag}
            onNodeDragStart={handleNodeDragStart}
            onConnect={handleConnect}
            fitView
            className="bg-background"
            minZoom={0.01}
            maxZoom={10}
            defaultEdgeOptions={{
              type: 'smoothstep',
            }}
            connectionLineStyle={{
              stroke: 'hsl(var(--primary))',
              strokeWidth: 2,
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
        
        {/* Search Box */}
        {showSearch ? (
          <div className="absolute bottom-6 left-6 bg-card border border-border rounded-lg shadow-lg p-3 w-80 z-10">
            <div className="flex items-center gap-2">
              <Search className="h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search theories and claims..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="flex-1 h-8 text-sm"
                autoFocus
              />
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setShowSearch(false);
                  setSearchQuery("");
                }}
                className="h-8 w-8 p-0"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            {searchQuery && (
              <div className="mt-2 text-xs text-muted-foreground">
                Searching across all nodes...
              </div>
            )}
          </div>
        ) : (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowSearch(true)}
            className="absolute bottom-6 left-6 z-10 shadow-lg"
          >
            <Search className="h-4 w-4" />
          </Button>
        )}
      </div>
    </div>
  );
};

export default NetworkMap;
