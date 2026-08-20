import { useMemo } from "react";
import { Dialog } from "../Dialogs/Dialog";
import type { TreeDoc } from "../../store/treeStore";
import { checkConsistency } from "../../utils/consistency";

export function ConsistencyCheck({
  doc,
  onClose,
  onFocus,
}: {
  doc: TreeDoc;
  onClose: () => void;
  onFocus: (id: string) => void;
}) {
  const issues = useMemo(() => checkConsistency(doc), [doc]);
  const errors = issues.filter((i) => i.severity === "error");
  const warnings = issues.filter((i) => i.severity === "warning");

  return (
    <Dialog title="Vérification de cohérence" onClose={onClose} wide>
      {issues.length === 0 ? (
        <p style={{ color: "var(--text-muted)", fontSize: 13 }}>
          ✅ Aucune incohérence détectée (dates, filiations, unions, jumeaux).
        </p>
      ) : (
        <>
          <p style={{ fontSize: 12, color: "var(--text-muted)", margin: 0 }}>
            {errors.length > 0 && `${errors.length} incohérence${errors.length > 1 ? "s" : ""} certaine${errors.length > 1 ? "s" : ""}`}
            {errors.length > 0 && warnings.length > 0 && " · "}
            {warnings.length > 0 && `${warnings.length} point${warnings.length > 1 ? "s" : ""} à vérifier`}
            {" — purement informatif, la saisie reste libre (dates approximatives, sources contradictoires…)."}
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: "60vh", overflowY: "auto" }}>
            {[...errors, ...warnings].map((issue) => (
              <button
                key={issue.id}
                className="timeline-row"
                style={{ gridTemplateColumns: "80px 1fr", textAlign: "left" }}
                onClick={() => {
                  const target = issue.personIds[0] ?? issue.unionIds[0];
                  if (target) {
                    onFocus(target);
                    onClose();
                  }
                }}
              >
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    textTransform: "uppercase",
                    color: issue.severity === "error" ? "var(--danger)" : "var(--warning)",
                  }}
                >
                  {issue.severity === "error" ? "⚠ Erreur" : "À vérifier"}
                </span>
                <span>
                  <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{issue.category} — </span>
                  {issue.message}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </Dialog>
  );
}
