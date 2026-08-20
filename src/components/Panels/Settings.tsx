import { Dialog } from "../Dialogs/Dialog";
import { SHORTCUTS } from "../../utils/shortcuts";

export function Settings({ onClose }: { onClose: () => void }) {
  const categories = [...new Set(SHORTCUTS.map((s) => s.category))];

  return (
    <Dialog title="Paramètres" onClose={onClose} wide>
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
