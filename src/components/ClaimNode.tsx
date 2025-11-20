import { memo } from "react";
import { Handle, Position, NodeProps } from "@xyflow/react";

export interface ClaimNodeData extends Record<string, unknown> {
  label: string;
  parentId: string;
  color?: string;
  isHovered?: boolean;
  onHover?: (hovered: boolean) => void;
}

const ClaimNode = memo(({ data }: NodeProps) => {
  const { label, color, isHovered, onHover } = data as ClaimNodeData;

  return (
    <div
      className="rounded-md shadow-md transition-all duration-300 backdrop-blur-sm cursor-pointer"
      style={{
        maxWidth: "220px",
        backgroundColor: `hsl(${color || '220 70% 55%'} / ${isHovered ? 0.25 : 0.12})`,
        borderWidth: isHovered ? '2px' : '1.5px',
        borderColor: `hsl(${color || '220 70% 55%'} / ${isHovered ? 0.8 : 0.4})`,
        opacity: isHovered ? 1 : 0.9,
      }}
      onMouseEnter={() => onHover?.(true)}
      onMouseLeave={() => onHover?.(false)}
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
