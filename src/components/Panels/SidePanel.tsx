import { useState } from "react";
import { useTreeStore, getAncestorIds } from "../../store/treeStore";
import { AddParentsDialog } from "../Dialogs/AddParentsDialog";
import { AddSiblingDialog } from "../Dialogs/AddSiblingDialog";
import { AddSpouseDialog } from "../Dialogs/AddSpouseDialog";
import { AddChildDialog } from "../Dialogs/AddChildDialog";
import { ConfirmDialog } from "../Dialogs/ConfirmDialog";
import { PersonRefPicker } from "../Dialogs/PersonRefPicker";
import type { PersonRef } from "../../store/treeStore";

type DialogKind =
  | "parents"
  | "sibling"
  | "spouse"
  | "child"
  | "deletePerson"
  | "deleteUnion"
  | "confirmAncestorsDeceased"
  | null;

export function SidePanel({ onClose }: { onClose: () => void }) {
  const doc = useTreeStore((s) => s.doc);
  const selectedId = useTreeStore((s) => s.selectedPersonId);
  const setSelected = useTreeStore((s) => s.setSelected);
  const updatePerson = useTreeStore((s) => s.updatePerson);
  const deletePerson = useTreeStore((s) => s.deletePerson);
  const markAncestorsDeceased = useTreeStore((s) => s.markAncestorsDeceased);
  const updateUnion = useTreeStore((s) => s.updateUnion);
  const deleteUnion = useTreeStore((s) => s.deleteUnion);
  const attachPartnerToUnion = useTreeStore((s) => s.attachPartnerToUnion);
  const [openDialog, setOpenDialog] = useState<DialogKind>(null);
  const [newPartner, setNewPartner] = useState<PersonRef>({ prénom: "", nom: "" });

  if (!selectedId) return null;
  const person = doc.persons[selectedId];
  const union = !person ? doc.unions[selectedId] : null;

  if (person) {
    return (
      <aside className="side-panel" aria-label="Détails de la personne">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2>{person.prénom} {person.nom || ""}</h2>
          <button className="btn" onClick={onClose} aria-label="Fermer le panneau">✕</button>
        </div>

        <div className="field-row">
          Prénom
          <input
            value={person.prénom}
            onChange={(e) => updatePerson(person.id, { prénom: e.target.value })}
          />
        </div>
        <div className="field-row">
          Nom
          <input
            value={person.nom}
            onChange={(e) => updatePerson(person.id, { nom: e.target.value })}
          />
        </div>
        <div className="field-row">
          Nom de naissance
          <input
            value={person.nomDeNaissance ?? ""}
            onChange={(e) => updatePerson(person.id, { nomDeNaissance: e.target.value })}
          />
        </div>
        <div className="field-row">
          Sexe
          <select
            value={person.sexe}
            onChange={(e) => updatePerson(person.id, { sexe: e.target.value as any })}
          >
            <option value="inconnu">Inconnu</option>
            <option value="F">Femme</option>
            <option value="M">Homme</option>
            <option value="X">Autre</option>
          </select>
        </div>
        <div className="field-row">
          Date de naissance
          <input
            type="date"
            value={person.dateNaissance ?? ""}
            onChange={(e) => updatePerson(person.id, { dateNaissance: e.target.value })}
          />
        </div>
        <div className="field-row">
          Lieu de naissance
          <input
            value={person.lieuNaissance ?? ""}
            onChange={(e) => updatePerson(person.id, { lieuNaissance: e.target.value })}
          />
        </div>
        <div className="field-row">
          <label style={{ display: "flex", gap: 6, alignItems: "center", flexDirection: "row" }}>
            <input
              type="checkbox"
              checked={!person.vivant}
              onChange={(e) => {
                const nowDeceased = e.target.checked;
                updatePerson(person.id, { vivant: !nowDeceased });
                if (nowDeceased && getAncestorIds(doc, person.id).length > 0) {
                  setOpenDialog("confirmAncestorsDeceased");
                }
              }}
            />
            Décédé(e)
          </label>
        </div>
        {!person.vivant && (
          <>
            <div className="field-row">
              Date de décès
              <input
                type="date"
                value={person.dateDécès ?? ""}
                onChange={(e) => updatePerson(person.id, { dateDécès: e.target.value })}
              />
            </div>
            <div className="field-row">
              Lieu de décès
              <input
                value={person.lieuDécès ?? ""}
                onChange={(e) => updatePerson(person.id, { lieuDécès: e.target.value })}
              />
            </div>
          </>
        )}
        <div className="field-row">
          Profession
          <input
            value={person.profession ?? ""}
            onChange={(e) => updatePerson(person.id, { profession: e.target.value })}
          />
        </div>
        <div className="field-row">
          Notes
          <textarea
            rows={3}
            value={person.notes ?? ""}
            onChange={(e) => updatePerson(person.id, { notes: e.target.value })}
          />
        </div>

        <div className="action-grid">
          <button className="btn" disabled={!!person.unionParentale} onClick={() => setOpenDialog("parents")}>
            + Parents
          </button>
          <button className="btn" onClick={() => setOpenDialog("sibling")}>
            + Frère/sœur
          </button>
          <button className="btn" onClick={() => setOpenDialog("spouse")}>
            + Conjoint
          </button>
          <button className="btn" onClick={() => setOpenDialog("child")}>
            + Enfant
          </button>
        </div>
        <button className="btn btn-danger" onClick={() => setOpenDialog("deletePerson")}>
          Supprimer cette personne
        </button>

        {openDialog === "parents" && (
          <AddParentsDialog personId={person.id} onClose={() => setOpenDialog(null)} />
        )}
        {openDialog === "sibling" && (
          <AddSiblingDialog personId={person.id} onClose={() => setOpenDialog(null)} />
        )}
        {openDialog === "spouse" && (
          <AddSpouseDialog personId={person.id} onClose={() => setOpenDialog(null)} />
        )}
        {openDialog === "child" && (
          <AddChildDialog personId={person.id} onClose={() => setOpenDialog(null)} />
        )}
        {openDialog === "deletePerson" && (
          <ConfirmDialog
            title="Supprimer cette personne"
            message={`Supprimer ${person.prénom} ${person.nom} ? Les unions qui n'ont plus ni partenaire ni enfant seront également supprimées.`}
            confirmLabel="Supprimer"
            onConfirm={() => {
              deletePerson(person.id);
              setSelected(null);
            }}
            onClose={() => setOpenDialog(null)}
          />
        )}
        {openDialog === "confirmAncestorsDeceased" && (
          <ConfirmDialog
            title="Marquer les ancêtres comme décédés"
            message={`${person.prénom} vient d'être marqué·e décédé·e. Marquer aussi les ${
              getAncestorIds(doc, person.id).length
            } ancêtre(s) connu(s) (parents, grands-parents… et leurs conjoint·e·s) comme décédé·e·s ?`}
            confirmLabel="Oui, marquer les ancêtres"
            danger={false}
            onConfirm={() => markAncestorsDeceased(person.id)}
            onClose={() => setOpenDialog(null)}
          />
        )}
      </aside>
    );
  }

  if (union) {
    return (
      <aside className="side-panel" aria-label="Détails de l'union">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2>Union</h2>
          <button className="btn" onClick={onClose} aria-label="Fermer le panneau">✕</button>
        </div>
        <div className="field-row">
          Type
          <select value={union.type} onChange={(e) => updateUnion(union.id, { type: e.target.value as any })}>
            <option value="mariage">Mariage</option>
            <option value="union libre">Union libre</option>
            <option value="divorce">Divorce</option>
            <option value="inconnu">Inconnu</option>
          </select>
        </div>
        <div className="field-row">
          Date de début
          <input
            type="date"
            value={union.dateDébut ?? ""}
            onChange={(e) => updateUnion(union.id, { dateDébut: e.target.value })}
          />
        </div>
        <div className="field-row">
          Date de fin
          <input
            type="date"
            value={union.dateFin ?? ""}
            onChange={(e) => updateUnion(union.id, { dateFin: e.target.value })}
          />
        </div>
        <div className="field-row">
          Lieu
          <input
            value={union.lieu ?? ""}
            onChange={(e) => updateUnion(union.id, { lieu: e.target.value })}
          />
        </div>

        <div>
          <strong style={{ fontSize: 12 }}>Partenaires</strong>
          <ul style={{ fontSize: 13, paddingLeft: 18 }}>
            {union.partenaires.map((pid) => (
              <li key={pid}>{doc.persons[pid]?.prénom} {doc.persons[pid]?.nom}</li>
            ))}
          </ul>
          {union.partenaires.length < 2 && (
            <PersonRefPicker
              allPersons={Object.values(doc.persons)}
              excludeIds={new Set(union.partenaires)}
              label="Rattacher un partenaire"
              value={newPartner}
              onChange={setNewPartner}
            />
          )}
          {union.partenaires.length < 2 && (
            <button
              className="btn"
              style={{ marginTop: 6 }}
              onClick={() => {
                attachPartnerToUnion(union.id, newPartner);
                setNewPartner({ prénom: "", nom: "" });
              }}
            >
              Rattacher
            </button>
          )}
        </div>

        <div>
          <strong style={{ fontSize: 12 }}>Enfants</strong>
          <ul style={{ fontSize: 13, paddingLeft: 18 }}>
            {union.enfants.map((e) => (
              <li key={e.personId}>
                {doc.persons[e.personId]?.prénom} {doc.persons[e.personId]?.nom}
                {e.lien !== "biologique" && <span className="badge" style={{ marginLeft: 6 }}>{e.lien}</span>}
              </li>
            ))}
          </ul>
        </div>

        <button className="btn btn-danger" onClick={() => setOpenDialog("deleteUnion")}>
          Supprimer cette union
        </button>
        {openDialog === "deleteUnion" && (
          <ConfirmDialog
            title="Supprimer cette union"
            message="Supprimer cette union ? Les enfants perdront leur rattachement à ces parents."
            confirmLabel="Supprimer"
            onConfirm={() => {
              deleteUnion(union.id);
              setSelected(null);
            }}
            onClose={() => setOpenDialog(null)}
          />
        )}
      </aside>
    );
  }

  return null;
}
