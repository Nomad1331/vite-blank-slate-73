import { memo } from "react";
import { Handle, Position, NodeProps } from "@xyflow/react";
import { ChevronDown, ChevronUp, Info } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";

export interface TheoryNodeData extends Record<string, unknown> {
  label: string;
  connectionCount: number;
  claims?: string[];
  isExpanded: boolean;
  onToggle: () => void;
  id: string;
  color?: string;
  isHovered?: boolean;
  onHover?: (hovered: boolean) => void;
}

const TheoryNode = memo(({ data }: NodeProps) => {
  const { label, connectionCount, claims = [], isExpanded, onToggle, id, color, isHovered, onHover } = data as TheoryNodeData;
  const navigate = useNavigate();

  return (
    <div
      className="bg-card rounded-lg transition-all duration-300 cursor-pointer relative"
      style={{
        minWidth: isExpanded ? "300px" : "180px",
        maxWidth: isExpanded ? "400px" : "180px",
        borderWidth: isHovered ? '3px' : '2px',
        borderColor: `hsl(${color || '220 70% 55%'})`,
        opacity: isHovered ? 1 : 0.95,
        boxShadow: `0 0 30px hsl(${color || '220 70% 55%'} / ${isHovered ? 0.6 : 0.4}), 0 0 60px hsl(${color || '220 70% 55%'} / ${isHovered ? 0.3 : 0.2})`,
      }}
      onClick={(e) => {
        // Only toggle if clicking on the background (not buttons)
        if ((e.target as HTMLElement).closest('button')) return;
        onToggle();
      }}
      onMouseEnter={() => onHover?.(true)}
      onMouseLeave={() => onHover?.(false)}
    >
      {/* Connection handles - visible connection points */}
      <Handle
        type="source"
        position={Position.Right}
        className="nodrag !w-4 !h-4 !border-2 !bg-card !rounded-full !cursor-crosshair"
        style={{ 
          borderColor: `hsl(${color || '220 70% 55%'})`,
          boxShadow: `0 0 8px hsl(${color || '220 70% 55%'} / 0.5)`,
        }}
        isConnectable={true}
      />
      <Handle
        type="target"
        position={Position.Left}
        className="nodrag !w-4 !h-4 !border-2 !bg-card !rounded-full !cursor-crosshair"
        style={{ 
          borderColor: `hsl(${color || '220 70% 55%'})`,
          boxShadow: `0 0 8px hsl(${color || '220 70% 55%'} / 0.5)`,
        }}
        isConnectable={true}
      />
      

      <div className="p-3">
        <div className="flex items-start justify-between gap-2 mb-1">
          <h3 
            className="font-semibold text-sm text-foreground line-clamp-2 flex-1"
          >
            {label}
          </h3>
          <div className="flex items-center gap-1 flex-shrink-0">
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 nodrag nopan"
              onClick={(e) => {
                e.stopPropagation();
                navigate(`/theory/${id}`);
              }}
            >
              <Info className="h-4 w-4" style={{ color: `hsl(${color || '220 70% 55%'})` }} />
            </Button>
            <button
              className="p-0.5 hover:bg-accent rounded transition-colors"
              onClick={(e) => { 
                e.stopPropagation(); 
                onToggle(); 
              }}
            >
              {isExpanded ? (
                <ChevronUp className="h-4 w-4" style={{ color: `hsl(${color || '220 70% 55%'})` }} />
              ) : (
                <ChevronDown className="h-4 w-4 text-muted-foreground" />
              )}
            </button>
          </div>
        </div>
        
        <p className="text-xs text-muted-foreground">
          {connectionCount} connections
          {isExpanded && claims.length > 0 && ` • ${claims.length} claims`}
        </p>
      </div>

    </div>
  );
});

TheoryNode.displayName = "TheoryNode";

export default TheoryNode;
