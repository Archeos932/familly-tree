import { useMemo, useState } from "react";
import { useTreeStore } from "../../store/treeStore";
import { fuzzyScore } from "../../utils/fuzzy";

export function SearchBar({
  onFocusPerson,
}: {
  onFocusPerson: (id: string) => void;
}) {
  const doc = useTreeStore((s) => s.doc);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  const results = useMemo(() => {
    if (query.trim().length === 0) return [];
    return Object.values(doc.persons)
      .map((p) => ({ p, score: fuzzyScore(query, `${p.prénom} ${p.nom} ${p.nomDeNaissance ?? ""}`) }))
      .filter((r): r is { p: (typeof doc.persons)[string]; score: number } => r.score !== null)
      .sort((a, b) => b.score - a.score)
      .slice(0, 10);
  }, [doc.persons, query]);

  return (
    <div className="search-bar">
      <input
        placeholder="Rechercher une personne…"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        aria-label="Rechercher une personne"
      />
      {open && results.length > 0 && (
        <div className="search-results" role="listbox">
          {results.map(({ p }) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                onFocusPerson(p.id);
                setOpen(false);
                setQuery(`${p.prénom} ${p.nom}`);
              }}
            >
              {p.prénom} {p.nom} {p.dateNaissance ? `(${p.dateNaissance.slice(0, 4)})` : ""}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
