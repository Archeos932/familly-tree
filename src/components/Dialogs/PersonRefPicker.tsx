import { useMemo, useState } from "react";
import type { Person } from "../../types/model";
import type { NewPersonInput, PersonRef } from "../../store/treeStore";
import { fuzzyScore } from "../../utils/fuzzy";
import { PartialDateInput } from "./PartialDateInput";

export interface PersonRefPickerProps {
  allPersons: Person[];
  excludeIds?: Set<string>;
  value: PersonRef;
  onChange: (ref: PersonRef) => void;
  label: string;
}

export function PersonRefPicker({
  allPersons,
  excludeIds,
  value,
  onChange,
  label,
}: PersonRefPickerProps) {
  const isExisting = "existingId" in value;
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"new" | "existing">(isExisting ? "existing" : "new");

  const results = useMemo(() => {
    if (mode !== "existing" || query.trim().length === 0) return [];
    return allPersons
      .filter((p) => !excludeIds?.has(p.id))
      .map((p) => ({ p, score: fuzzyScore(query, `${p.prénom} ${p.nom}`) }))
      .filter((r): r is { p: Person; score: number } => r.score !== null)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);
  }, [allPersons, excludeIds, mode, query]);

  const newProps = (isExisting ? {} : value) as NewPersonInput;

  return (
    <fieldset style={{ border: "1px solid var(--border)", borderRadius: 8, padding: 10 }}>
      <legend style={{ fontSize: 12, color: "var(--text-muted)" }}>{label}</legend>
      <div className="toolbar-group" role="tablist" aria-label={`Mode — ${label}`}>
        <button
          type="button"
          className="btn"
          aria-pressed={mode === "new"}
          style={mode === "new" ? { borderColor: "var(--accent)" } : undefined}
          onClick={() => {
            setMode("new");
            onChange({ prénom: "", nom: "" });
          }}
        >
          Nouvelle personne
        </button>
        <button
          type="button"
          className="btn"
          aria-pressed={mode === "existing"}
          style={mode === "existing" ? { borderColor: "var(--accent)" } : undefined}
          onClick={() => setMode("existing")}
        >
          Personne existante
        </button>
      </div>

      {mode === "new" ? (
        <div className="field-row" style={{ marginTop: 8 }}>
          <label>
            Prénom
            <input
              value={newProps.prénom ?? ""}
              onChange={(e) => onChange({ ...newProps, prénom: e.target.value })}
            />
          </label>
          <label>
            Nom
            <input
              value={newProps.nom ?? ""}
              onChange={(e) => onChange({ ...newProps, nom: e.target.value })}
            />
          </label>
          <label>
            Sexe
            <select
              value={newProps.sexe ?? "inconnu"}
              onChange={(e) => onChange({ ...newProps, sexe: e.target.value as Person["sexe"] })}
            >
              <option value="inconnu">Inconnu</option>
              <option value="F">Femme</option>
              <option value="M">Homme</option>
              <option value="X">Autre</option>
            </select>
          </label>
          <label>
            Date de naissance
            <PartialDateInput
              ariaLabel="Date de naissance"
              value={newProps.dateNaissance}
              onChange={(dateNaissance) => onChange({ ...newProps, dateNaissance })}
            />
          </label>
        </div>
      ) : (
        <div style={{ marginTop: 8, position: "relative" }}>
          <input
            placeholder="Rechercher une personne…"
            value={
              isExisting
                ? allPersons.find((p) => p.id === (value as any).existingId)
                    ? `${allPersons.find((p) => p.id === (value as any).existingId)!.prénom} ${allPersons.find((p) => p.id === (value as any).existingId)!.nom}`
                    : query
                : query
            }
            onChange={(e) => setQuery(e.target.value)}
          />
          {results.length > 0 && (
            <div className="search-results" style={{ position: "static", marginTop: 4 }}>
              {results.map(({ p }) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    onChange({ existingId: p.id });
                    setQuery(`${p.prénom} ${p.nom}`);
                  }}
                >
                  {p.prénom} {p.nom}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </fieldset>
  );
}
