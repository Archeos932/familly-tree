import { useState } from "react";
import { Dialog } from "./Dialog";
import { PersonRefPicker } from "./PersonRefPicker";
import { PartialDateInput } from "./PartialDateInput";
import { useTreeStore, type PersonRef } from "../../store/treeStore";
import type { TypeUnion } from "../../types/model";

export function AddSpouseDialog({
  personId,
  onClose,
  onCreated,
}: {
  personId: string;
  onClose: () => void;
  onCreated?: (id: string) => void;
}) {
  const doc = useTreeStore((s) => s.doc);
  const addSpouse = useTreeStore((s) => s.addSpouse);
  const [spouse, setSpouse] = useState<PersonRef>({ prénom: "", nom: "" });
  const [type, setType] = useState<TypeUnion>("mariage");
  const [dateDébut, setDateDébut] = useState<string | undefined>(undefined);
  const [dateFin, setDateFin] = useState<string | undefined>(undefined);

  function submit() {
    const unionId = addSpouse(personId, spouse, type, dateDébut, dateFin);
    // addSpouse renvoie l'id de l'UNION, pas de la personne créée : on
    // relit l'état frais du store (plutôt que `doc`, potentiellement pas
    // encore réconcilié dans ce rendu) pour retrouver le/la conjoint·e.
    const newUnion = useTreeStore.getState().doc.unions[unionId];
    const newSpouseId = newUnion?.partenaires.find((p) => p !== personId);
    if (newSpouseId) onCreated?.(newSpouseId);
    onClose();
  }

  return (
    <Dialog title="Ajouter un conjoint" onClose={onClose}>
      <PersonRefPicker
        allPersons={Object.values(doc.persons)}
        excludeIds={new Set([personId])}
        label="Conjoint(e)"
        value={spouse}
        onChange={setSpouse}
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
      <label className="field-row">
        Date de début
        <PartialDateInput ariaLabel="Date de début" value={dateDébut} onChange={setDateDébut} />
      </label>
      <label className="field-row">
        Date de fin
        <PartialDateInput ariaLabel="Date de fin" value={dateFin} onChange={setDateFin} />
      </label>
      <div className="dialog-actions">
        <button className="btn" onClick={onClose}>Annuler</button>
        <button className="btn btn-primary" onClick={submit}>Ajouter</button>
      </div>
    </Dialog>
  );
}
