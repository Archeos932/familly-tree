import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { TreeDoc } from "../../store/treeStore";
import { buildFanChart, donutSegmentPath, segmentLabelPoint, sosaAngleRange } from "../../utils/fanChart";
import { generationColor } from "../../utils/geoStats";
import { fuzzyScore } from "../../utils/fuzzy";

const SIZE = 720;
const CENTER = SIZE / 2;
const CENTER_RADIUS = 46;
const RING_WIDTH = 56;
const MIN_GEN = 2;
const MAX_GEN = 7;

function personLabel(doc: TreeDoc, id: string): string {
  const p = doc.persons[id];
  return p ? `${p.prénom} ${p.nom}`.trim() : "?";
}

export function FanChartView({
  doc,
  initialFocalId,
  onClose,
  onFocus,
}: {
  doc: TreeDoc;
  initialFocalId: string | null;
  onClose: () => void;
  onFocus: (id: string) => void;
}) {
  const [focalId, setFocalId] = useState<string | null>(initialFocalId);
  const [generations, setGenerations] = useState(5);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);

  const nodes = useMemo(() => (focalId ? buildFanChart(doc, focalId, generations) : []), [doc, focalId, generations]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const searchResults = useMemo(() => {
    if (query.trim().length === 0) return [];
    return Object.values(doc.persons)
      .map((p) => ({ p, score: fuzzyScore(query, `${p.prénom} ${p.nom}`) }))
      .filter((r): r is { p: (typeof doc.persons)[string]; score: number } => r.score !== null)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);
  }, [doc.persons, query]);

  const focalPerson = focalId ? doc.persons[focalId] : null;

  return createPortal(
    <div className="map-fullscreen">
      <div className="map-toolbar">
        <strong style={{ fontSize: 14 }}>🌀 Éventail généalogique</strong>
        <div style={{ position: "relative" }}>
          <input
            placeholder="Personne au centre…"
            value={focalPerson ? `${focalPerson.prénom} ${focalPerson.nom}` : query}
            onChange={(e) => {
              setFocalId(null);
              setQuery(e.target.value);
              setSearchOpen(true);
            }}
            onFocus={() => setSearchOpen(true)}
            onBlur={() => setTimeout(() => setSearchOpen(false), 150)}
            style={{ width: 200 }}
          />
          {searchOpen && searchResults.length > 0 && (
            <div className="search-results" style={{ position: "absolute" }}>
              {searchResults.map(({ p }) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setFocalId(p.id);
                    setQuery("");
                    setSearchOpen(false);
                  }}
                >
                  {p.prénom} {p.nom}
                </button>
              ))}
            </div>
          )}
        </div>
        <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 4 }}>
          Générations
          <select value={generations} onChange={(e) => setGenerations(Number(e.target.value))}>
            {Array.from({ length: MAX_GEN - MIN_GEN + 1 }, (_, i) => MIN_GEN + i).map((g) => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
        </label>
        <div className="toolbar-spacer" />
        <button className="btn" onClick={onClose} aria-label="Fermer l'éventail">✕ Fermer</button>
      </div>

      <div className="map-canvas-wrap" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
        {!focalId ? (
          <p style={{ color: "var(--text-muted)", fontSize: 13 }}>
            Recherchez une personne pour la placer au centre de l'éventail.
          </p>
        ) : (
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} style={{ width: "min(100%, 90vh)", height: "min(100%, 90vh)" }}>
            {nodes
              .filter((n) => n.generation >= 1)
              .map((n) => {
                const [start, end] = sosaAngleRange(n.sosa);
                const r0 = CENTER_RADIUS + (n.generation - 1) * RING_WIDTH;
                const r1 = r0 + RING_WIDTH;
                const label = segmentLabelPoint(CENTER, CENTER, r0, r1, start, end);
                const normalizedAngle = ((label.angleDeg % 360) + 360) % 360;
                const textRotation = normalizedAngle > 90 && normalizedAngle < 270 ? normalizedAngle + 180 : normalizedAngle;
                const person = doc.persons[n.personId];
                return (
                  <g key={n.sosa}>
                    <path
                      d={donutSegmentPath(CENTER, CENTER, r0, r1, start, end)}
                      fill={generationColor(n.generation, 1, generations)}
                      fillOpacity={0.7}
                      stroke="var(--surface)"
                      strokeWidth={1}
                      className="fan-segment"
                      onClick={() => {
                        onFocus(n.personId);
                        onClose();
                      }}
                    >
                      <title>{personLabel(doc, n.personId)}</title>
                    </path>
                    {end - start > 8 && (
                      <text
                        x={label.x}
                        y={label.y}
                        transform={`rotate(${textRotation} ${label.x} ${label.y})`}
                        textAnchor="middle"
                        className="fan-label"
                        pointerEvents="none"
                      >
                        {person ? `${person.prénom} ${person.nom}`.trim().slice(0, 22) : "?"}
                      </text>
                    )}
                  </g>
                );
              })}
            <circle cx={CENTER} cy={CENTER} r={CENTER_RADIUS} className="fan-center" />
            {focalPerson && (
              <text x={CENTER} y={CENTER} textAnchor="middle" className="fan-center-label">
                <tspan x={CENTER} dy="-0.3em">{focalPerson.prénom}</tspan>
                <tspan x={CENTER} dy="1.2em">{focalPerson.nom}</tspan>
              </text>
            )}
          </svg>
        )}
      </div>
    </div>,
    document.body
  );
}
