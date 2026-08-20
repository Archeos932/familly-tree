import { useState } from "react";
import { Dialog } from "./Dialog";
import { PersonRefPicker } from "./PersonRefPicker";
import { useTreeStore, type PersonRef } from "../../store/treeStore";
import type { TypeUnion } from "../../types/model";

export function AddParentsDialog({
  personId,
  onClose,
  onCreated,
}: {
  personId: string;
  onClose: () => void;
  onCreated?: (id: string) => void;
}) {
  const doc = useTreeStore((s) => s.doc);
  const addParents = useTreeStore((s) => s.addParents);
  const [parentA, setParentA] = useState<PersonRef>({ prénom: "", nom: doc.persons[personId]?.nom ?? "" });
  const [hasSecondParent, setHasSecondParent] = useState(true);
  const [parentB, setParentB] = useState<PersonRef>({ prénom: "", nom: doc.persons[personId]?.nom ?? "" });
  const [type, setType] = useState<TypeUnion>("mariage");
  const [error, setError] = useState<string | null>(null);

  function submit() {
    try {
      const unionId = addParents(personId, parentA, hasSecondParent ? parentB : null, type);
      onCreated?.(unionId);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Dialog title="Ajouter les parents" onClose={onClose}>
      <PersonRefPicker
        allPersons={Object.values(doc.persons)}
        excludeIds={new Set([personId])}
        label="Premier parent"
        value={parentA}
        onChange={setParentA}
      />
      <label style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center" }}>
        <input
          type="checkbox"
          checked={hasSecondParent}
          onChange={(e) => setHasSecondParent(e.target.checked)}
        />
        Ajouter un second parent
      </label>
      {hasSecondParent && (
        <PersonRefPicker
          allPersons={Object.values(doc.persons)}
          excludeIds={new Set([personId])}
          label="Second parent"
          value={parentB}
          onChange={setParentB}
        />
      )}
      <label className="field-row">
        Type d'union
        <select value={type} onChange={(e) => setType(e.target.value as TypeUnion)}>
          <option value="mariage">Mariage</option>
          <option value="union libre">Union libre</option>
          <option value="divorce">Divorce</option>
          <option value="inconnu">Inconnu</option>
        </select>
      </label>
      {error && <p style={{ color: "var(--danger)", fontSize: 12 }}>{error}</p>}
      <div className="dialog-actions">
        <button className="btn" onClick={onClose}>Annuler</button>
        <button className="btn btn-primary" onClick={submit}>Ajouter</button>
      </div>
    </Dialog>
  );
}
