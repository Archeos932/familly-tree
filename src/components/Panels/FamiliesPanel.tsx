import { useMemo, useState } from "react";
import { Dialog } from "../Dialogs/Dialog";
import type { TreeDoc } from "../../store/treeStore";
import { buildFamilyOverview, type FamilyOverview } from "../../utils/families";

function FamilyCard({
  family,
  doc,
  onFocus,
  onNavigate,
}: {
  family: FamilyOverview;
  doc: TreeDoc;
  onFocus: (id: string) => void;
  onNavigate: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const span = family.birthYearSpan;

  return (
    <div className="family-card">
      <button className="family-card-header" onClick={() => setExpanded((v) => !v)}>
        <strong>{family.displayName}</strong>
        <span style={{ color: "var(--text-muted)", fontSize: 12 }}>
          {family.personCount} personne{family.personCount > 1 ? "s" : ""}
        </span>
      </button>
      <div className="family-card-meta">
        <span>👤 {family.livingCount} vivant·e·s · {family.deceasedCount} décédé·e·s</span>
        {span && (
          <span>
            📅 {span.min} – {span.max}
            {span.max > span.min ? ` (${span.max - span.min} ans dans l'arbre)` : ""}
          </span>
        )}
        {family.averageLifespan !== null && (
          <span>⏳ longévité moyenne {family.averageLifespan} ans (sur {family.lifespanSampleSize})</span>
        )}
      </div>
      {expanded && (
        <ul className="family-card-members">
          {family.memberIds.map((id) => {
            const p = doc.persons[id];
            if (!p) return null;
            return (
              <li key={id}>
                <button
                  onClick={() => {
                    onFocus(id);
                    onNavigate();
                  }}
                >
                  {p.prénom} {p.nom}
                  {p.dateNaissance ? ` (${p.dateNaissance.slice(0, 4)})` : ""}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function FamiliesPanel({
  doc,
  onClose,
  onFocus,
}: {
  doc: TreeDoc;
  onClose: () => void;
  onFocus: (id: string) => void;
}) {
  const families = useMemo(() => buildFamilyOverview(Object.values(doc.persons)), [doc.persons]);

  return (
    <Dialog title="Familles" onClose={onClose} wide>
      {families.length === 0 ? (
        <p style={{ color: "var(--text-muted)", fontSize: 13 }}>
          Ajoutez des personnes avec un nom de famille pour voir apparaître des familles.
        </p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: "65vh", overflowY: "auto" }}>
          {families.map((family) => (
            <FamilyCard key={family.displayName} family={family} doc={doc} onFocus={onFocus} onNavigate={onClose} />
          ))}
        </div>
      )}
    </Dialog>
  );
}
