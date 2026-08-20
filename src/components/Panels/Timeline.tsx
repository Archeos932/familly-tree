import { useMemo, useState } from "react";
import { Dialog } from "../Dialogs/Dialog";
import type { TreeDoc } from "../../store/treeStore";
import { formatPartialDate } from "../../utils/dates";

type EventKind = "naissance" | "deces" | "union" | "fin-union";

interface TimelineEvent {
  /** date ISO (potentiellement partielle) — sert au tri chronologique. */
  date: string;
  kind: EventKind;
  label: string;
  detail?: string;
  /** id de personne ou d'union à sélectionner/centrer au clic. */
  focusId: string;
}

const KIND_LABEL: Record<EventKind, string> = {
  naissance: "Naissance",
  deces: "Décès",
  union: "Union",
  "fin-union": "Fin d'union",
};

function buildEvents(doc: TreeDoc): TimelineEvent[] {
  const events: TimelineEvent[] = [];
  for (const p of Object.values(doc.persons)) {
    const nomComplet = `${p.prénom} ${p.nom}`.trim();
    if (p.dateNaissance) {
      events.push({
        date: p.dateNaissance,
        kind: "naissance",
        label: `Naissance — ${nomComplet}`,
        detail: p.lieuNaissance,
        focusId: p.id,
      });
    }
    if (p.dateDécès) {
      events.push({
        date: p.dateDécès,
        kind: "deces",
        label: `Décès — ${nomComplet}`,
        detail: p.lieuDécès,
        focusId: p.id,
      });
    }
  }
  for (const u of Object.values(doc.unions)) {
    const names =
      u.partenaires
        .map((pid) => doc.persons[pid])
        .filter((p): p is (typeof doc.persons)[string] => !!p)
        .map((p) => `${p.prénom} ${p.nom}`.trim())
        .join(" & ") || "partenaire inconnu";
    if (u.dateDébut) {
      const verb = u.type === "mariage" ? "Mariage" : u.type === "union libre" ? "Début d'union libre" : "Union";
      events.push({ date: u.dateDébut, kind: "union", label: `${verb} — ${names}`, detail: u.lieu, focusId: u.id });
    }
    if (u.dateFin) {
      const verb = u.type === "divorce" ? "Divorce" : "Fin d'union";
      events.push({ date: u.dateFin, kind: "fin-union", label: `${verb} — ${names}`, focusId: u.id });
    }
  }
  return events;
}

export function Timeline({
  doc,
  onClose,
  onFocus,
}: {
  doc: TreeDoc;
  onClose: () => void;
  onFocus: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [descending, setDescending] = useState(false);

  const events = useMemo(() => {
    const all = buildEvents(doc).sort((a, b) => a.date.localeCompare(b.date));
    const filtered = query.trim()
      ? all.filter((e) => e.label.toLowerCase().includes(query.trim().toLowerCase()))
      : all;
    return descending ? [...filtered].reverse() : filtered;
  }, [doc, query, descending]);

  return (
    <Dialog title="Frise chronologique" onClose={onClose} wide>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <input
          style={{ flex: 1 }}
          placeholder="Filtrer par nom…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button className="btn" onClick={() => setDescending((v) => !v)}>
          {descending ? "Plus récent → ancien" : "Plus ancien → récent"}
        </button>
      </div>

      {events.length === 0 ? (
        <p style={{ color: "var(--text-muted)", fontSize: 13 }}>
          Aucun événement daté {query ? "pour ce filtre" : "dans cet arbre"}.
        </p>
      ) : (
        <div style={{ overflowY: "auto", maxHeight: "60vh", display: "flex", flexDirection: "column", gap: 2 }}>
          {events.map((e, i) => (
            <button
              key={`${e.focusId}-${e.kind}-${i}`}
              className="timeline-row"
              onClick={() => {
                onFocus(e.focusId);
                onClose();
              }}
            >
              <span className="timeline-date">{formatPartialDate(e.date) || "?"}</span>
              <span className={`timeline-kind timeline-kind-${e.kind}`}>{KIND_LABEL[e.kind]}</span>
              <span className="timeline-label">
                {e.label}
                {e.detail ? ` · ${e.detail}` : ""}
              </span>
            </button>
          ))}
        </div>
      )}
    </Dialog>
  );
}
