import { describe, expect, it } from "vitest";
import { buildFamilyOverview } from "./families";
import type { Person } from "../types/model";

function p(over: Partial<Person> & { id: string }): Person {
  return {
    prénom: over.id,
    nom: "Dupont",
    sexe: "inconnu",
    vivant: true,
    champsPersonnalisés: [],
    unions: [],
    ...over,
  };
}

describe("buildFamilyOverview", () => {
  it("regroupe par nom normalisé (casse/accents ignorés) et compte les effectifs", () => {
    const overview = buildFamilyOverview([
      p({ id: "a", nom: "Dupont" }),
      p({ id: "b", nom: "DUPONT" }),
      p({ id: "c", nom: "Martin" }),
    ]);
    const dupont = overview.find((f) => f.displayName === "Dupont")!;
    expect(dupont.personCount).toBe(2);
    const martin = overview.find((f) => f.displayName === "Martin")!;
    expect(martin.personCount).toBe(1);
  });

  it("calcule l'étendue des années de naissance connues", () => {
    const overview = buildFamilyOverview([
      p({ id: "a", dateNaissance: "1900" }),
      p({ id: "b", dateNaissance: "1980" }),
      p({ id: "c" }), // pas de date, ignoré pour le calcul de l'étendue
    ]);
    expect(overview[0].birthYearSpan).toEqual({ min: 1900, max: 1980 });
  });

  it("renvoie une étendue nulle quand aucune date de naissance n'est connue", () => {
    const overview = buildFamilyOverview([p({ id: "a" }), p({ id: "b" })]);
    expect(overview[0].birthYearSpan).toBeNull();
  });

  it("calcule la longévité moyenne uniquement sur les décès avec naissance ET décès connus", () => {
    const overview = buildFamilyOverview([
      p({ id: "a", vivant: false, dateNaissance: "1900", dateDécès: "1970" }), // 70
      p({ id: "b", vivant: false, dateNaissance: "1900", dateDécès: "1980" }), // 80
      p({ id: "c", vivant: true, dateNaissance: "1990" }), // vivant, exclu
    ]);
    expect(overview[0].lifespanSampleSize).toBe(2);
    expect(overview[0].averageLifespan).toBe(75);
  });

  it("trie les membres par date de naissance croissante, les dates inconnues en dernier", () => {
    const overview = buildFamilyOverview([
      p({ id: "sansDate" }),
      p({ id: "récent", dateNaissance: "1980" }),
      p({ id: "ancien", dateNaissance: "1900" }),
    ]);
    expect(overview[0].memberIds).toEqual(["ancien", "récent", "sansDate"]);
  });

  it("trie les familles par effectif décroissant", () => {
    const overview = buildFamilyOverview([
      p({ id: "a", nom: "Petit" }),
      p({ id: "b", nom: "Grand" }),
      p({ id: "c", nom: "Grand" }),
    ]);
    expect(overview.map((f) => f.displayName)).toEqual(["Grand", "Petit"]);
  });

  it("ignore les personnes sans nom renseigné", () => {
    const overview = buildFamilyOverview([p({ id: "a", nom: "" })]);
    expect(overview).toEqual([]);
  });
});
