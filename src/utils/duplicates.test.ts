import { describe, expect, it } from "vitest";
import { findLikelyDuplicates } from "./duplicates";
import type { Person } from "../types/model";

function p(over: Partial<Person> & { id: string }): Person {
  return {
    prénom: "Jean",
    nom: "Dupont",
    sexe: "inconnu",
    vivant: true,
    champsPersonnalisés: [],
    unions: [],
    ...over,
  };
}

describe("findLikelyDuplicates", () => {
  it("signale deux personnes de même nom sans date de naissance", () => {
    const pairs = findLikelyDuplicates([p({ id: "a" }), p({ id: "b" })]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0].reason).toBe("même nom");
  });

  it("signale deux personnes de même nom nées la même année", () => {
    const pairs = findLikelyDuplicates([
      p({ id: "a", dateNaissance: "1950-03-01" }),
      p({ id: "b", dateNaissance: "1950-11-01" }),
    ]);
    expect(pairs).toHaveLength(1);
  });

  it("ignore l'orthographe des accents/casse pour comparer les noms", () => {
    const pairs = findLikelyDuplicates([
      p({ id: "a", prénom: "François", nom: "Élise" }),
      p({ id: "b", prénom: "francois", nom: "elise" }),
    ]);
    expect(pairs).toHaveLength(1);
  });

  it("ne signale rien pour des noms différents", () => {
    const pairs = findLikelyDuplicates([p({ id: "a", nom: "Dupont" }), p({ id: "b", nom: "Martin" })]);
    expect(pairs).toEqual([]);
  });

  it("ne signale rien quand les dates de naissance sont trop éloignées (homonymes)", () => {
    const pairs = findLikelyDuplicates([
      p({ id: "a", dateNaissance: "1850" }),
      p({ id: "b", dateNaissance: "1990" }),
    ]);
    expect(pairs).toEqual([]);
  });

  it("ignore les personnes sans prénom ni nom", () => {
    const pairs = findLikelyDuplicates([
      p({ id: "a", prénom: "", nom: "" }),
      p({ id: "b", prénom: "", nom: "" }),
    ]);
    expect(pairs).toEqual([]);
  });
});
