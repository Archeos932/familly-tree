import type { LayoutNode } from "../../layout/types";
import type { Union } from "../../types/model";

export interface UnionNodeProps {
  node: LayoutNode;
  union: Union;
  selected: boolean;
  highlighted: boolean;
  /** fait partie du chemin de parenté actuellement mis en évidence. */
  onPath?: boolean;
  onSelect: (id: string) => void;
  onHoverChange?: (hovering: boolean) => void;
}

const TYPE_LABEL: Record<Union["type"], string> = {
  mariage: "mariage",
  "union libre": "union libre",
  divorce: "divorce",
  inconnu: "union (type inconnu)",
};

export function UnionNode({
  node,
  union,
  selected,
  highlighted,
  onPath,
  onSelect,
  onHoverChange,
}: UnionNodeProps) {
  const r = node.width / 2;
  // langage visuel façon arbre généalogique classique : losange plein pour
  // un mariage, losange creux pour une union libre, losange plein barré
  // pour un divorce, simple point pour un type inconnu.
  const isDot = union.type === "inconnu";
  const dotR = r * 0.55;
  const diamond = `M 0 ${-r} L ${r} 0 L 0 ${r} L ${-r} 0 Z`;

  return (
    <g
      className={[
        "node-group",
        "union-node",
        `union-type-${union.type.replace(/\s+/g, "-")}`,
        selected ? "selected" : "",
        highlighted ? "highlighted" : "",
        onPath ? "on-path" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      transform={`translate(${node.x} ${node.y})`}
      role="button"
      tabIndex={0}
      aria-label={`Union — ${TYPE_LABEL[union.type]}`}
      onClick={() => onSelect(union.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(union.id);
        }
      }}
      onMouseEnter={() => onHoverChange?.(true)}
      onMouseLeave={() => onHoverChange?.(false)}
    >
      {/* zone de clic généreuse, invisible */}
      <circle className="union-hit-area" r={Math.max(r, 14)} fill="transparent" />
      {isDot ? (
        <circle className="union-shape" r={dotR} />
      ) : (
        <path className="union-shape" d={diamond} />
      )}
      {union.type === "divorce" && (
        <line
          className="union-divorce-slash"
          x1={-r * 0.8}
          y1={r * 0.8}
          x2={r * 0.8}
          y2={-r * 0.8}
        />
      )}
    </g>
  );
}
