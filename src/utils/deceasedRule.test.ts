import { describe, expect, it } from "vitest";
import { findLivingBornBeforeYear } from "./deceasedRule";
import type { Person } from "../types/model";

function p(over: Partial<Person> & { id: string }): Person {
  return {
    prénom: over.id,
    nom: "Test",
    sexe: "inconnu",
    vivant: true,
    champsPersonnalisés: [],
    unions: [],
    ...over,
  };
}

describe("findLivingBornBeforeYear", () => {
  it("sélectionne les personnes vivantes nées avant le seuil", () => {
    const ids = findLivingBornBeforeYear(
      [p({ id: "a", dateNaissance: "1900" }), p({ id: "b", dateNaissance: "2000" })],
      1950
    );
    expect(ids).toEqual(["a"]);
  });

  it("ignore les personnes déjà marquées décédées", () => {
    const ids = findLivingBornBeforeYear([p({ id: "a", dateNaissance: "1900", vivant: false })], 1950);
    expect(ids).toEqual([]);
  });

  it("ignore les personnes sans date de naissance connue", () => {
    const ids = findLivingBornBeforeYear([p({ id: "a" })], 1950);
    expect(ids).toEqual([]);
  });

  it("n'inclut pas une personne née exactement l'année du seuil (comparaison stricte)", () => {
    const ids = findLivingBornBeforeYear([p({ id: "a", dateNaissance: "1950" })], 1950);
    expect(ids).toEqual([]);
  });
});
