import { useMemo, useState } from "react";
import { Dialog } from "../Dialogs/Dialog";
import { SHORTCUTS } from "../../utils/shortcuts";
import { useTreeStore } from "../../store/treeStore";
import {
  findLivingBornBeforeYear,
  loadDeceasedThresholdYear,
  saveDeceasedThresholdYear,
} from "../../utils/deceasedRule";

export function Settings({ onClose }: { onClose: () => void }) {
  const categories = [...new Set(SHORTCUTS.map((s) => s.category))];
  const persons = useTreeStore((s) => s.doc.persons);
  const markBornBeforeAsDeceased = useTreeStore((s) => s.markBornBeforeAsDeceased);

  const [thresholdYear, setThresholdYear] = useState(() => loadDeceasedThresholdYear());
  const [resultMessage, setResultMessage] = useState<string | null>(null);

  const affectedCount = useMemo(
    () => findLivingBornBeforeYear(Object.values(persons), thresholdYear).length,
    [persons, thresholdYear]
  );

  function handleYearChange(value: string) {
    const year = parseInt(value, 10);
    if (!Number.isFinite(year)) return;
    setThresholdYear(year);
    saveDeceasedThresholdYear(year);
    setResultMessage(null);
  }

  function handleApply() {
    const count = markBornBeforeAsDeceased(thresholdYear);
    setResultMessage(
      count > 0
        ? `${count} personne${count > 1 ? "s" : ""} marquée${count > 1 ? "s" : ""} décédée${count > 1 ? "s" : ""}.`
        : "Aucune personne concernée."
    );
  }

  return (
    <Dialog title="Paramètres" onClose={onClose} wide>
      <section>
        <h4 style={{ margin: "0 0 8px", fontSize: 14 }}>⚰️ Décès présumé par ancienneté</h4>
        <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "0 0 8px" }}>
          Marque décédée toute personne encore vivante née avant cette année. Ne change rien tant
          que vous ne cliquez pas sur « Mettre à jour » — le réglage est mémorisé pour les
          prochaines ouvertures, mais l'action reste manuelle et s'annule d'un coup avec Ctrl/Cmd+Z.
        </p>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
            Née avant
            <input
              type="number"
              value={thresholdYear}
              onChange={(e) => handleYearChange(e.target.value)}
              style={{ width: 90 }}
            />
          </label>
          <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
            {affectedCount > 0
              ? `${affectedCount} personne${affectedCount > 1 ? "s" : ""} concernée${affectedCount > 1 ? "s" : ""}`
              : "Aucune personne concernée actuellement"}
          </span>
          <button className="btn" disabled={affectedCount === 0} onClick={handleApply}>
            Mettre à jour l'arbre
          </button>
        </div>
        {resultMessage && (
          <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 6 }}>✅ {resultMessage}</p>
        )}
      </section>

      <section>
        <h4 style={{ margin: "0 0 8px", fontSize: 14 }}>⌨️ Raccourcis clavier</h4>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {categories.map((category) => (
            <div key={category}>
              <strong style={{ fontSize: 12, color: "var(--text-muted)" }}>{category}</strong>
              <table className="shortcut-table">
                <tbody>
                  {SHORTCUTS.filter((s) => s.category === category).map((s) => (
                    <tr key={s.keys + s.description}>
                      <td>
                        <kbd>{s.keys}</kbd>
                      </td>
                      <td>{s.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      </section>
    </Dialog>
  );
}
