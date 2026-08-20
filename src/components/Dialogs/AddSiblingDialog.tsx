import { useState } from "react";
import { Dialog } from "./Dialog";
import { PersonRefPicker } from "./PersonRefPicker";
import { useTreeStore, type PersonRef } from "../../store/treeStore";
import type { TypeUnion } from "../../types/model";

type Mode = "memeParents" | "demiFrere" | "nouveauxParents";

export function AddSiblingDialog({
  personId,
  onClose,
  onCreated,
}: {
  personId: string;
  onClose: () => void;
  onCreated?: (id: string) => void;
}) {
  const doc = useTreeStore((s) => s.doc);
  const person = doc.persons[personId];
  const hasParents = !!person.unionParentale;
  const parentUnion = person.unionParentale ? doc.unions[person.unionParentale] : null;

  const [mode, setMode] = useState<Mode>(hasParents ? "memeParents" : "nouveauxParents");
  const [sibling, setSibling] = useState<PersonRef>({ prénom: "", nom: person.nom });
  const [keepParentId, setKeepParentId] = useState<string>(parentUnion?.partenaires[0] ?? "");
  const [otherParent, setOtherParent] = useState<PersonRef>({ prénom: "", nom: "" });
  const [type, setType] = useState<TypeUnion>("mariage");
  const [parentA, setParentA] = useState<PersonRef>({ prénom: "", nom: person.nom });
  const [parentB, setParentB] = useState<PersonRef>({ prénom: "", nom: "" });

  const addSiblingSameParents = useTreeStore((s) => s.addSiblingSameParents);
  const addHalfSibling = useTreeStore((s) => s.addHalfSibling);
  const addSiblingNewParents = useTreeStore((s) => s.addSiblingNewParents);

  function submit() {
    let newId: string | null = null;
    if (mode === "memeParents") {
      newId = addSiblingSameParents(personId, sibling);
    } else if (mode === "demiFrere") {
      newId = addHalfSibling(personId, keepParentId, otherParent, sibling, type);
    } else {
      newId = addSiblingNewParents(personId, parentA, parentB, sibling, type);
    }
    if (newId) onCreated?.(newId);
    onClose();
  }

  return (
    <Dialog title="Ajouter un frère ou une sœur" onClose={onClose}>
      <div className="choice-list" role="radiogroup" aria-label="Type de fratrie">
        <button
          type="button"
          className={`choice-card${mode === "memeParents" ? " active" : ""}`}
          disabled={!hasParents}
          role="radio"
          aria-checked={mode === "memeParents"}
          onClick={() => setMode("memeParents")}
        >
          <strong>Mêmes deux parents</strong>
          <div style={{ color: "var(--text-muted)" }}>
            {hasParents ? "Ajoute l'enfant à l'union parentale existante." : "Indisponible : cette personne n'a pas encore de parents enregistrés."}
          </div>
        </button>
        <button
          type="button"
          className={`choice-card${mode === "demiFrere" ? " active" : ""}`}
          disabled={!hasParents}
          role="radio"
          aria-checked={mode === "demiFrere"}
          onClick={() => setMode("demiFrere")}
        >
          <strong>Même parent, autre conjoint (demi-frère / demi-sœur)</strong>
          <div style={{ color: "var(--text-muted)" }}>Choisissez lequel des deux parents est partagé.</div>
        </button>
        <button
          type="button"
          className={`choice-card${mode === "nouveauxParents" ? " active" : ""}`}
          role="radio"
          aria-checked={mode === "nouveauxParents"}
          onClick={() => setMode("nouveauxParents")}
        >
          <strong>Créer de nouveaux parents</strong>
          <div style={{ color: "var(--text-muted)" }}>
            {hasParents
              ? "Crée une union parentale distincte, sans rapport avec les parents actuels."
              : "Crée les parents de cette personne, puis y rattache le nouveau frère/sœur."}
          </div>
        </button>
      </div>

      {mode === "demiFrere" && parentUnion && (
        <>
          <label className="field-row">
            Parent partagé
            <select value={keepParentId} onChange={(e) => setKeepParentId(e.target.value)}>
              {parentUnion.partenaires.map((pid) => (
                <option key={pid} value={pid}>
                  {doc.persons[pid]?.prénom} {doc.persons[pid]?.nom}
                </option>
              ))}
            </select>
          </label>
          <PersonRefPicker
            allPersons={Object.values(doc.persons)}
            label="Autre parent"
            value={otherParent}
            onChange={setOtherParent}
          />
          <label className="field-row">
            Type d'union
            <select value={type} onChange={(e) => setType(e.target.value as TypeUnion)}>
              <option value="mariage">Mariage</option>
              <option value="union libre">Union libre</option>
              <option value="divorce">Divorce</option>
              <option value="inconnu">Inconnu</option>
            </select>
          </label>
        </>
      )}

      {mode === "nouveauxParents" && (
        <>
          <PersonRefPicker
            allPersons={Object.values(doc.persons)}
            label="Premier parent"
            value={parentA}
            onChange={setParentA}
          />
          <PersonRefPicker
            allPersons={Object.values(doc.persons)}
            label="Second parent"
            value={parentB}
            onChange={setParentB}
          />
        </>
      )}

      <PersonRefPicker
        allPersons={Object.values(doc.persons)}
        excludeIds={new Set([personId])}
        label="Frère / sœur"
        value={sibling}
        onChange={setSibling}
      />

      <div className="dialog-actions">
        <button className="btn" onClick={onClose}>Annuler</button>
        <button className="btn btn-primary" onClick={submit}>Ajouter</button>
      </div>
    </Dialog>
  );
}
