import { useEffect } from "react";
import { createPortal } from "react-dom";
import type { TreeDoc } from "../../store/treeStore";
import { buildFamilySheet } from "../../utils/familySheet";
import { formatPartialDate } from "../../utils/dates";
import type { Person } from "../../types/model";

const TYPE_LABEL: Record<string, string> = {
  mariage: "Mariage",
  "union libre": "Union libre",
  divorce: "Divorce",
  inconnu: "Union",
};

function personLine(p: Person): string {
  const parts = [`${p.prénom} ${p.nom}`.trim()];
  const born = formatPartialDate(p.dateNaissance);
  const died = formatPartialDate(p.dateDécès);
  if (born || p.lieuNaissance) parts.push(`né·e${born ? ` le ${born}` : ""}${p.lieuNaissance ? ` à ${p.lieuNaissance}` : ""}`);
  if (!p.vivant && (died || p.lieuDécès)) parts.push(`décédé·e${died ? ` le ${died}` : ""}${p.lieuDécès ? ` à ${p.lieuDécès}` : ""}`);
  return parts.join(" — ");
}

export function FamilySheetView({
  doc,
  personId,
  onClose,
}: {
  doc: TreeDoc;
  personId: string;
  onClose: () => void;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const sheet = buildFamilySheet(doc, personId);
  if (!sheet) return null;

  return createPortal(
    <div className="map-fullscreen">
      <div className="map-toolbar no-print">
        <strong style={{ fontSize: 14 }}>🖨 Fiche familiale</strong>
        <button className="btn btn-primary" onClick={() => window.print()}>Imprimer</button>
        <div className="toolbar-spacer" />
        <button className="btn" onClick={onClose} aria-label="Fermer la fiche familiale">✕ Fermer</button>
      </div>

      <div className="family-sheet-print">
        <h1>{sheet.person.prénom} {sheet.person.nom}</h1>
        <p className="family-sheet-meta">{personLine(sheet.person)}</p>
        {sheet.person.profession && <p className="family-sheet-meta">Profession : {sheet.person.profession}</p>}

        {sheet.parents.length > 0 && (
          <section>
            <h2>Parents</h2>
            <ul>
              {sheet.parents.map((parent) => (
                <li key={parent.id}>{personLine(parent)}</li>
              ))}
            </ul>
          </section>
        )}

        {sheet.unions.map((u, i) => (
          <section key={u.union.id}>
            <h2>
              {TYPE_LABEL[u.union.type] ?? "Union"}
              {u.spouse ? ` avec ${u.spouse.prénom} ${u.spouse.nom}` : ""}
              {u.union.dateDébut ? ` — ${formatPartialDate(u.union.dateDébut)}` : ""}
              {u.union.dateFin ? ` à ${formatPartialDate(u.union.dateFin)}` : ""}
              {u.union.lieu ? ` (${u.union.lieu})` : ""}
            </h2>
            {u.spouse && <p className="family-sheet-meta">{personLine(u.spouse)}</p>}
            {u.children.length > 0 ? (
              <>
                <h3>Enfants</h3>
                <ul>
                  {u.children.map((child) => (
                    <li key={child.id}>{personLine(child)}</li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="family-sheet-meta">Aucun enfant enregistré.</p>
            )}
            {i < sheet.unions.length - 1 && <hr />}
          </section>
        ))}

        {sheet.person.notes && (
          <section>
            <h2>Notes</h2>
            <p style={{ whiteSpace: "pre-wrap" }}>{sheet.person.notes}</p>
          </section>
        )}
      </div>
    </div>,
    document.body
  );
}
