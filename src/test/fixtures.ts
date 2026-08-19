import type { Person, Sexe, Union, TypeUnion, EnfantRef } from "../types/model";

export function person(
  id: string,
  overrides: Partial<Person> = {}
): Person {
  return {
    id,
    prénom: overrides.prénom ?? id,
    nom: overrides.nom ?? "Test",
    sexe: (overrides.sexe as Sexe) ?? "inconnu",
    vivant: overrides.vivant ?? true,
    champsPersonnalisés: [],
    unions: [],
    ...overrides,
  };
}

export function union(
  id: string,
  partenaires: string[],
  enfants: (string | EnfantRef)[] = [],
  overrides: Partial<Union> = {}
): Union {
  return {
    id,
    partenaires,
    type: (overrides.type as TypeUnion) ?? "mariage",
    enfants: enfants.map((e) =>
      typeof e === "string" ? { personId: e, lien: "biologique" } : e
    ),
    ...overrides,
  };
}

export const DEFAULT_CARD_SIZE = { width: 160, height: 70 };

export function constantCardSize() {
  return () => DEFAULT_CARD_SIZE;
}
