import { memo } from "react";
import { Handle, Position, NodeProps } from "@xyflow/react";

export interface ClaimNodeData extends Record<string, unknown> {
  label: string;
  parentId: string;
}

const ClaimNode = memo(({ data }: NodeProps) => {
  const { label } = data as ClaimNodeData;

  return (
    <div
      className="bg-secondary/80 border border-primary/40 rounded-md shadow-md transition-all duration-300 backdrop-blur-sm"
      style={{
        maxWidth: "220px",
      }}
    >
      <Handle type="target" position={Position.Top} className="opacity-0" />
      
      <div className="p-2.5">
        <p className="text-xs text-foreground/90 leading-relaxed">
          {label}
        </p>
      </div>

      <Handle type="source" position={Position.Bottom} className="opacity-0" />
    </div>
  );
});

ClaimNode.displayName = "ClaimNode";

export default ClaimNode;
