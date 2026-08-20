import { useState } from "react";
import { Dialog } from "./Dialog";
import { PersonRefPicker } from "./PersonRefPicker";
import { useTreeStore, type PersonRef } from "../../store/treeStore";
import type { LienFiliation } from "../../types/model";

export function AddChildDialog({
  personId,
  onClose,
  onCreated,
}: {
  personId: string;
  onClose: () => void;
  onCreated?: (id: string) => void;
}) {
  const doc = useTreeStore((s) => s.doc);
  const addChildToUnion = useTreeStore((s) => s.addChildToUnion);
  const createSoloUnion = useTreeStore((s) => s.createSoloUnion);
  const person = doc.persons[personId];
  const unions = person.unions.map((id) => doc.unions[id]).filter(Boolean);

  const [unionId, setUnionId] = useState<string>(unions[0]?.id ?? "");
  const [child, setChild] = useState<PersonRef>({ prénom: "", nom: person.nom });
  const [lien, setLien] = useState<LienFiliation>("biologique");

  function partnerLabel(id: string) {
    const other = doc.unions[id].partenaires.find((p) => p !== personId);
    if (!other) return "(parent unique)";
    const p = doc.persons[other];
    return p ? `${p.prénom} ${p.nom}` : "?";
  }

  function submit() {
    let targetUnion = unionId;
    if (!targetUnion) {
      targetUnion = createSoloUnion(personId);
    }
    const newId = addChildToUnion(targetUnion, child, lien);
    onCreated?.(newId);
    onClose();
  }

  return (
    <Dialog title="Ajouter un enfant" onClose={onClose}>
      {unions.length > 0 ? (
        <label className="field-row">
          Rattacher à l'union
          <select value={unionId} onChange={(e) => setUnionId(e.target.value)}>
            {unions.map((u) => (
              <option key={u.id} value={u.id}>
                avec {partnerLabel(u.id)}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
          Cette personne n'a pas encore d'union : une union "parent unique" sera créée automatiquement.
        </p>
      )}
      <PersonRefPicker
        allPersons={Object.values(doc.persons)}
        excludeIds={new Set([personId])}
        label="Enfant"
        value={child}
        onChange={setChild}
      />
      <label className="field-row">
        Lien de filiation
        <select value={lien} onChange={(e) => setLien(e.target.value as LienFiliation)}>
          <option value="biologique">Biologique</option>
          <option value="adopté">Adopté</option>
          <option value="reconnu">Reconnu</option>
        </select>
      </label>
      <div className="dialog-actions">
        <button className="btn" onClick={onClose}>Annuler</button>
        <button className="btn btn-primary" onClick={submit}>Ajouter</button>
      </div>
    </Dialog>
  );
}
