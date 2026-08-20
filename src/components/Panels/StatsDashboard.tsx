import { useMemo } from "react";
import { Dialog } from "../Dialogs/Dialog";
import type { TreeDoc } from "../../store/treeStore";
import type { LayoutResult } from "../../layout/types";
import { computeStats } from "../../utils/stats";

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="stat-card">
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

function TopList({ title, entries }: { title: string; entries: { label: string; count: number }[] }) {
  if (entries.length === 0) return null;
  const max = entries[0].count;
  return (
    <div>
      <strong style={{ fontSize: 12, color: "var(--text-muted)" }}>{title}</strong>
      <ul className="stat-top-list">
        {entries.map((e) => (
          <li key={e.label}>
            <span className="stat-top-label">{e.label}</span>
            <span className="stat-top-bar-wrap">
              <span className="stat-top-bar" style={{ width: `${(e.count / max) * 100}%` }} />
            </span>
            <span className="stat-top-count">{e.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function StatsDashboard({
  doc,
  layout,
  onClose,
  onFocus,
}: {
  doc: TreeDoc;
  layout: LayoutResult | null;
  onClose: () => void;
  onFocus: (id: string) => void;
}) {
  const stats = useMemo(() => computeStats(doc, layout), [doc, layout]);

  return (
    <Dialog title="Statistiques de l'arbre" onClose={onClose} wide>
      <div className="stat-grid">
        <StatCard label="Personnes" value={String(stats.personCount)} />
        <StatCard label="Unions" value={String(stats.unionCount)} />
        <StatCard label="Vivant·e·s" value={String(stats.livingCount)} />
        <StatCard label="Décédé·e·s" value={String(stats.deceasedCount)} />
        <StatCard
          label="Longévité moyenne"
          value={stats.averageLifespan !== null ? `${stats.averageLifespan} ans` : "—"}
          sub={stats.lifespanSampleSize > 0 ? `sur ${stats.lifespanSampleSize} personne${stats.lifespanSampleSize > 1 ? "s" : ""}` : "aucune donnée"}
        />
        <StatCard
          label="Générations"
          value={stats.generationCount !== null ? String(stats.generationCount) : "—"}
          sub={stats.widestGeneration ? `rangée la plus large : ${stats.widestGeneration.count} personnes` : undefined}
        />
      </div>

      {stats.oldestLiving && (
        <button className="btn" style={{ alignSelf: "flex-start" }} onClick={() => { onFocus(stats.oldestLiving!.id); onClose(); }}>
          👴 Doyen·ne de l'arbre : {stats.oldestLiving.nom} ({stats.oldestLiving.age} ans)
        </button>
      )}

      {stats.largestSiblingGroup && (
        <button className="btn" style={{ alignSelf: "flex-start" }} onClick={() => { onFocus(stats.largestSiblingGroup!.unionId); onClose(); }}>
          👨‍👩‍👧‍👦 Plus grande fratrie : {stats.largestSiblingGroup.count} enfants
        </button>
      )}

      <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
        <TopList title="Prénoms les plus fréquents" entries={stats.topPrénoms} />
        <TopList title="Lieux les plus fréquents" entries={stats.topLieux} />
      </div>

      {stats.personCount === 0 && (
        <p style={{ color: "var(--text-muted)", fontSize: 13 }}>
          Ajoutez des personnes à l'arbre pour voir apparaître des statistiques.
        </p>
      )}
    </Dialog>
  );
}
