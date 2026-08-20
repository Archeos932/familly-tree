import { useMemo } from "react";
import { Dialog } from "../Dialogs/Dialog";
import type { TreeDoc } from "../../store/treeStore";
import type { LayoutResult } from "../../layout/types";
import { computeStats, MIN_MEANINGFUL_SAMPLE } from "../../utils/stats";

function StatCard({
  label,
  value,
  sub,
  warning,
}: {
  label: string;
  value: string;
  sub?: string;
  warning?: string;
}) {
  return (
    <div className="stat-card">
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
      {sub && <div className="stat-sub">{sub}</div>}
      {warning && <div className="stat-warning">⚠️ {warning}</div>}
    </div>
  );
}

function CompletenessList({ stats }: { stats: { field: string; label: string; known: number; total: number }[] }) {
  if (stats.length === 0) return null;
  return (
    <div>
      <strong style={{ fontSize: 12, color: "var(--text-muted)" }}>Complétude des données</strong>
      <ul className="stat-top-list">
        {stats.map((s) => {
          const pct = s.total > 0 ? Math.round((s.known / s.total) * 100) : 0;
          return (
            <li key={s.field}>
              <span className="stat-top-label">{s.label}</span>
              <span className="stat-top-bar-wrap">
                <span className="stat-top-bar" style={{ width: `${pct}%` }} />
              </span>
              <span className="stat-top-count">{s.known}/{s.total}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function TopList({ title, entries }: { title: string; entries: { label: string; count: number }[] }) {
  const max = entries[0]?.count ?? 0;
  return (
    <div>
      <strong style={{ fontSize: 12, color: "var(--text-muted)" }}>{title}</strong>
      {entries.length === 0 ? (
        <p className="stat-warning" style={{ marginTop: 4 }}>
          ⚠️ Pas assez de données renseignées pour ce classement.
        </p>
      ) : (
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
      )}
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

  const lifespanWarning =
    stats.lifespanSampleSize === 0
      ? "Aucun décès avec date de naissance ET de décès connues — les personnes vivantes ne sont jamais comptées dans cette moyenne."
      : stats.lifespanSampleSize < MIN_MEANINGFUL_SAMPLE
        ? `Basé sur seulement ${stats.lifespanSampleSize} personne${stats.lifespanSampleSize > 1 ? "s" : ""} — peu représentatif.`
        : undefined;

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
          sub={
            stats.lifespanSampleSize > 0
              ? `sur ${stats.lifespanSampleSize} personne${stats.lifespanSampleSize > 1 ? "s" : ""} décédée${stats.lifespanSampleSize > 1 ? "s" : ""} (naissance + décès connus)`
              : undefined
          }
          warning={lifespanWarning}
        />
        <StatCard
          label="Générations"
          value={stats.generationCount !== null ? String(stats.generationCount) : "—"}
          sub={stats.widestGeneration ? `rangée la plus large : ${stats.widestGeneration.count} personnes` : undefined}
          warning={stats.generationCount === null ? "Arbre pas encore calculé." : undefined}
        />
      </div>

      {stats.oldestLiving ? (
        <button className="btn" style={{ alignSelf: "flex-start" }} onClick={() => { onFocus(stats.oldestLiving!.id); onClose(); }}>
          👴 Doyen·ne de l'arbre : {stats.oldestLiving.nom} ({stats.oldestLiving.age} ans)
        </button>
      ) : (
        <p className="stat-warning">
          ⚠️ Doyen·ne : pas assez de données (aucune personne vivante avec date de naissance connue).
        </p>
      )}

      {stats.largestSiblingGroup ? (
        <button className="btn" style={{ alignSelf: "flex-start" }} onClick={() => { onFocus(stats.largestSiblingGroup!.unionId); onClose(); }}>
          👨‍👩‍👧‍👦 Plus grande fratrie : {stats.largestSiblingGroup.count} enfants
        </button>
      ) : (
        <p className="stat-warning">⚠️ Plus grande fratrie : aucune fratrie enregistrée pour l'instant.</p>
      )}

      <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
        <TopList title="Prénoms les plus fréquents" entries={stats.topPrénoms} />
        <TopList title="Lieux les plus fréquents" entries={stats.topLieux} />
        <CompletenessList stats={stats.completeness} />
      </div>

      {stats.personCount === 0 && (
        <p className="stat-warning">
          ⚠️ Ajoutez des personnes à l'arbre pour voir apparaître des statistiques.
        </p>
      )}
    </Dialog>
  );
}
