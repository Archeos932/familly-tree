import { useState } from "react";
import { precisionOf, type DatePrecision } from "../../utils/dates";

/** Champ de date à précision variable : toutes les dates de ce modèle
 * acceptent un ISO 8601 partiel ("1923", "1923-05" ou "1923-05-14", cf.
 * types/model.ts), mais un `<input type="date">` natif refuse toute valeur
 * qui n'est pas un jour complet — impossible d'y saisir juste une année.
 * Ce composant ajoute un sélecteur de précision qui bascule entre
 * `type="date"`, `type="month"` et un simple champ numérique pour l'année
 * seule, sans jamais inventer un jour/mois qu'on ne connaît pas. Ne rend
 * pas son propre label — à intégrer dans le `.field-row`/`<label>` de
 * l'appelant, comme les autres champs de date de l'app.
 *
 * La précision n'est déduite de `value` qu'à l'initialisation : si elle se
 * resynchronisait à chaque frappe, taper une année chiffre par chiffre
 * repasserait le champ en précision "jour" tant que les 4 chiffres n'y
 * sont pas (une valeur de longueur 1-3 ne correspond à aucune précision
 * connue). Pour resynchroniser sur un changement réellement externe (ex.
 * chargement d'une autre personne), l'appelant doit passer une `key` React
 * différente (ex. `key={person.id}`) plutôt que de compter sur un effet. */
export function PartialDateInput({
  ariaLabel,
  value,
  onChange,
}: {
  ariaLabel: string;
  value?: string;
  onChange: (value: string | undefined) => void;
}) {
  const [precision, setDatePrecision] = useState<DatePrecision>(() => precisionOf(value));

  function handleDatePrecisionChange(next: DatePrecision) {
    setDatePrecision(next);
    if (!value) return;
    // Tronque la valeur existante à la nouvelle précision (jamais
    // l'inverse : on ne peut pas inventer un jour ou un mois inconnu).
    if (next === "année") onChange(value.slice(0, 4));
    else if (next === "mois" && value.length < 7) onChange(undefined);
  }

  return (
    <div style={{ display: "flex", gap: 6 }}>
      {precision === "jour" && (
        <input
          type="date"
          aria-label={ariaLabel}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value || undefined)}
          style={{ flex: 1 }}
        />
      )}
      {precision === "mois" && (
        <input
          type="month"
          aria-label={ariaLabel}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value || undefined)}
          style={{ flex: 1 }}
        />
      )}
      {precision === "année" && (
        <input
          type="number"
          aria-label={ariaLabel}
          placeholder="AAAA"
          inputMode="numeric"
          min={1}
          max={9999}
          value={value ?? ""}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, "").slice(0, 4);
            onChange(digits || undefined);
          }}
          style={{ flex: 1 }}
        />
      )}
      <select
        value={precision}
        onChange={(e) => handleDatePrecisionChange(e.target.value as DatePrecision)}
        style={{ flex: "0 0 auto" }}
        aria-label={`Précision — ${ariaLabel}`}
      >
        <option value="jour">Jour exact</option>
        <option value="mois">Mois connu</option>
        <option value="année">Année seulement</option>
      </select>
    </div>
  );
}
