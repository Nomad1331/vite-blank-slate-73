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
}

const TheoryNode = memo(({ data }: NodeProps) => {
  const { label, connectionCount, claims = [], isExpanded, onToggle, id } = data as TheoryNodeData;
  const navigate = useNavigate();

  return (
    <div
      className="bg-card border border-primary rounded-lg shadow-lg transition-all duration-300 cursor-pointer"
      style={{
        minWidth: isExpanded ? "300px" : "180px",
        maxWidth: isExpanded ? "400px" : "180px",
      }}
      onClick={(e) => {
        // Only toggle if clicking on the background (not buttons)
        if ((e.target as HTMLElement).closest('button')) return;
        onToggle();
      }}
    >
      <Handle type="target" position={Position.Top} className="opacity-0" />
      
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
              <Info className="h-4 w-4 text-primary" />
            </Button>
            <button
              className="p-0.5 hover:bg-accent rounded transition-colors"
              onClick={(e) => { 
                e.stopPropagation(); 
                onToggle(); 
              }}
            >
              {isExpanded ? (
                <ChevronUp className="h-4 w-4 text-primary" />
              ) : (
                <ChevronDown className="h-4 w-4 text-muted-foreground" />
              )}
            </button>
          </div>
        </div>
        
        <p className="text-xs text-muted-foreground">
          {connectionCount} connections
        </p>

        {isExpanded && claims.length > 0 && (
          <div className="mt-3 pt-3 border-t border-border space-y-2">
            <p className="text-xs font-medium text-primary">Claims:</p>
            <ul className="space-y-1.5">
              {claims.map((claim, index) => (
                <li key={index} className="text-xs text-muted-foreground flex gap-2">
                  <span className="text-primary flex-shrink-0">•</span>
                  <span className="line-clamp-3">{claim}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <Handle type="source" position={Position.Bottom} className="opacity-0" />
    </div>
  );
});

TheoryNode.displayName = "TheoryNode";

export default TheoryNode;
