import type { LayoutNode } from "../../layout/types";
import type { Person } from "../../types/model";
import {
  avatarRadius,
  AVATAR_MARGIN_LEFT,
  AVATAR_TEXT_GAP,
  CARD_RIGHT_PADDING,
  personYearsLabel,
} from "../../layout/cardSize";

const SEXE_SYMBOL: Record<Person["sexe"], string> = {
  M: "♂",
  F: "♀",
  X: "⚥",
  inconnu: "?",
};

export interface PersonCardProps {
  node: LayoutNode;
  person: Person;
  selected: boolean;
  highlighted: boolean;
  /** membre de la famille directe de la personne actuellement survolée/
   * sélectionnée (conjoint·e, parent, enfant) — halo discret pour aider à
   * suivre les liens dans un arbre chargé. */
  familyActive?: boolean;
  /** fait partie du chemin de parenté actuellement mis en évidence (cf.
   * "Lien de parenté avec…" dans le panneau de détails). */
  onPath?: boolean;
  /** repère de génération à afficher en médaillon (ex : "G2", "+3", "-1"),
   * ou undefined pour ne rien afficher (repère désactivé). */
  generationLabel?: string;
  generationTitle?: string;
  onSelect: (id: string) => void;
  onOpenDetails: (id: string) => void;
  onHoverChange?: (hovering: boolean) => void;
}

export function PersonCard({
  node,
  person,
  selected,
  highlighted,
  familyActive,
  onPath,
  generationLabel,
  generationTitle,
  onSelect,
  onOpenDetails,
  onHoverChange,
}: PersonCardProps) {
  const w = node.width;
  const h = node.height;
  const deceased = !person.vivant;
  const avatarR = avatarRadius(h);
  const avatarCx = -w / 2 + avatarR + AVATAR_MARGIN_LEFT;
  const textX = avatarCx + avatarR + AVATAR_TEXT_GAP;
  const textClipWidth = Math.max(0, w / 2 - CARD_RIGHT_PADDING - textX);
  const clipId = `text-clip-${person.id}`;
  const cardClipId = `card-clip-${person.id}`;

  return (
    <g
      className={[
        "node-group",
        "person-card",
        selected ? "selected" : "",
        deceased ? "deceased" : "",
        highlighted ? "highlighted" : "",
        familyActive ? "family-active" : "",
        onPath ? "on-path" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      transform={`translate(${node.x} ${node.y})`}
      role="button"
      tabIndex={0}
      aria-label={`${person.prénom} ${person.nom}, ${personYearsLabel(person)}`}
      onClick={() => onSelect(person.id)}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onOpenDetails(person.id);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(person.id);
        }
      }}
      onMouseEnter={() => onHoverChange?.(true)}
      onMouseLeave={() => onHoverChange?.(false)}
      onFocus={() => onHoverChange?.(true)}
      onBlur={() => onHoverChange?.(false)}
    >
      <defs>
        <clipPath id={cardClipId}>
          <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={10} />
        </clipPath>
        <clipPath id={clipId}>
          <rect x={textX} y={-h / 2} width={textClipWidth} height={h} />
        </clipPath>
      </defs>
      <rect
        className="card-bg"
        x={-w / 2}
        y={-h / 2}
        width={w}
        height={h}
        rx={10}
      />
      {deceased && (
        <path
          className="mourning-ribbon"
          clipPath={`url(#${cardClipId})`}
          d={`M ${-w / 2} ${-h / 2} h 18 L ${-w / 2} ${-h / 2 + 18} Z`}
          aria-hidden="true"
        />
      )}
      {person.groupeJumeaux && (
        <path
          className="twin-marker"
          d={`M ${-w / 2 + 4} ${-h / 2 + 4} l 8 0 l 0 8 z`}
          aria-hidden="true"
        />
      )}
      <circle
        className={`avatar-ring sexe-${person.sexe}`}
        cx={avatarCx}
        cy={0}
        r={avatarR}
        strokeWidth={2}
      />
      {person.photo ? (
        <image
          href={person.photo}
          x={avatarCx - avatarR}
          y={-avatarR}
          width={avatarR * 2}
          height={avatarR * 2}
          clipPath={`circle(${avatarR}px at ${avatarR}px ${avatarR}px)`}
          preserveAspectRatio="xMidYMid slice"
        />
      ) : (
        <text x={avatarCx} y={4} fontSize={12} textAnchor="middle" fill="var(--text-muted)">
          {SEXE_SYMBOL[person.sexe]}
        </text>
      )}
      <g clipPath={`url(#${clipId})`}>
        <text className="name" x={textX} y={-2} textAnchor="start">
          {person.prénom} {person.nom}
        </text>
        <text className="years" x={textX} y={14} textAnchor="start">
          {personYearsLabel(person)}
        </text>
      </g>
      {generationLabel && (
        <g
          className="generation-badge"
          transform={`translate(${w / 2 - 6 - generationLabel.length * 3} ${-h / 2 + 11})`}
        >
          <title>{generationTitle}</title>
          <rect
            x={-6 - generationLabel.length * 3}
            y={-9}
            width={12 + generationLabel.length * 6}
            height={18}
            rx={9}
          />
          <text textAnchor="middle" dominantBaseline="central" y={0.5}>
            {generationLabel}
          </text>
        </g>
      )}
    </g>
  );
}
