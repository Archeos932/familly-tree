import { Dialog } from "./Dialog";
import type { DuplicatePair } from "../../utils/duplicates";

/** Averti après l'analyse d'un import GEDCOM que des personnes semblent
 * dupliquées dans le fichier source — ne fusionne jamais automatiquement
 * (choix laissé à l'utilisateur·rice), juste un signalement avant
 * d'importer, pour ne pas se retrouver avec des doublons sans le savoir. */
export function DuplicateWarningDialog({
  pairs,
  onCancel,
  onContinue,
}: {
  pairs: DuplicatePair[];
  onCancel: () => void;
  onContinue: () => void;
}) {
  return (
    <Dialog title="Doublons probables détectés" onClose={onCancel}>
      <p style={{ fontSize: 13 }}>
        {pairs.length} paire{pairs.length > 1 ? "s" : ""} de personnes semblent identiques dans ce fichier (même nom,
        naissance proche). Rien n'est fusionné automatiquement — vous pourrez les rapprocher ou les supprimer
        manuellement après import.
      </p>
      <ul style={{ fontSize: 13, paddingLeft: 18, maxHeight: 240, overflowY: "auto" }}>
        {pairs.map((pair, i) => (
          <li key={i}>
            <strong>{pair.personA.prénom} {pair.personA.nom}</strong> — {pair.reason}
          </li>
        ))}
      </ul>
      <div className="dialog-actions">
        <button className="btn" onClick={onCancel}>Annuler l'import</button>
        <button className="btn btn-primary" onClick={onContinue}>Importer quand même</button>
      </div>
    </Dialog>
  );
}
