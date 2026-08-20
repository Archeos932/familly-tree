import { describe, expect, it } from "vitest";
import { computeCompleteness, computeStats } from "./stats";
import type { TreeDoc } from "../store/treeStore";
import type { Person, Union } from "../types/model";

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

function makeDoc(persons: Person[], unions: Union[] = []): TreeDoc {
  const personsRec: Record<string, Person> = {};
  for (const person of persons) personsRec[person.id] = person;
  const unionsRec: Record<string, Union> = {};
  for (const u of unions) unionsRec[u.id] = u;
  return {
    meta: { titre: "t", crééLe: "", modifiéLe: "" },
    persons: personsRec,
    unions: unionsRec,
    vueParDéfaut: { mode: "arbre", zoom: 1, pan: { x: 0, y: 0 } },
  };
}

describe("computeStats", () => {
  it("compte les personnes vivantes/décédées et les unions", () => {
    const doc = makeDoc(
      [p({ id: "a", vivant: true }), p({ id: "b", vivant: false })],
      [{ id: "u1", partenaires: ["a", "b"], type: "mariage", enfants: [] }]
    );
    const stats = computeStats(doc, null);
    expect(stats.personCount).toBe(2);
    expect(stats.unionCount).toBe(1);
    expect(stats.livingCount).toBe(1);
    expect(stats.deceasedCount).toBe(1);
  });

  it("calcule la longévité moyenne uniquement sur les décès avec naissance ET décès connus", () => {
    const doc = makeDoc([
      p({ id: "a", vivant: false, dateNaissance: "1900-01-01", dateDécès: "1970-01-01" }), // 70
      p({ id: "b", vivant: false, dateNaissance: "1900-01-01", dateDécès: "1980-01-01" }), // 80
      p({ id: "c", vivant: false, dateNaissance: "1900-01-01" }), // décès inconnu, exclu
      p({ id: "d", vivant: true, dateNaissance: "1990-01-01" }), // vivant, exclu de la moyenne
    ]);
    const stats = computeStats(doc, null);
    expect(stats.lifespanSampleSize).toBe(2);
    expect(stats.averageLifespan).toBe(75);
  });

  it("identifie le prénom et le lieu les plus fréquents", () => {
    const doc = makeDoc([
      p({ id: "a", prénom: "Jean", lieuNaissance: "Paris" }),
      p({ id: "b", prénom: "Jean", lieuNaissance: "Lyon" }),
      p({ id: "c", prénom: "Marie", lieuNaissance: "Paris" }),
    ]);
    const stats = computeStats(doc, null);
    expect(stats.topPrénoms[0]).toEqual({ label: "Jean", count: 2 });
    expect(stats.topLieux[0]).toEqual({ label: "Paris", count: 2 });
  });

  it("trouve la plus grande fratrie", () => {
    const doc = makeDoc(
      [p({ id: "a" }), p({ id: "b" }), p({ id: "c1" }), p({ id: "c2" }), p({ id: "c3" })],
      [
        { id: "u1", partenaires: ["a", "b"], type: "mariage", enfants: [
          { personId: "c1", lien: "biologique" },
          { personId: "c2", lien: "biologique" },
          { personId: "c3", lien: "biologique" },
        ] },
      ]
    );
    const stats = computeStats(doc, null);
    expect(stats.largestSiblingGroup).toEqual({ count: 3, unionId: "u1" });
  });

  it("renvoie des stats neutres pour un arbre vide", () => {
    const stats = computeStats(makeDoc([]), null);
    expect(stats.personCount).toBe(0);
    expect(stats.averageLifespan).toBeNull();
    expect(stats.largestSiblingGroup).toBeNull();
    expect(stats.oldestLiving).toBeNull();
  });
});

describe("computeCompleteness", () => {
  it("calcule le taux de remplissage de chaque champ sur l'ensemble des personnes", () => {
    const stats = computeCompleteness([
      p({ id: "a", dateNaissance: "1950", sexe: "M" }),
      p({ id: "b", sexe: "F" }),
    ]);
    const dateNaissance = stats.find((s) => s.field === "dateNaissance")!;
    expect(dateNaissance).toEqual({ field: "dateNaissance", label: "Date de naissance", known: 1, total: 2 });
    const sexe = stats.find((s) => s.field === "sexe")!;
    expect(sexe.known).toBe(2);
  });

  it("ne compte le lieu/date de décès que parmi les personnes décédées", () => {
    const stats = computeCompleteness([
      p({ id: "a", vivant: false, dateDécès: "1990" }),
      p({ id: "b", vivant: false }), // décédé sans date connue
      p({ id: "c", vivant: true }), // vivant : n'entre pas dans le dénominateur
    ]);
    const dateDécès = stats.find((s) => s.field === "dateDécès")!;
    expect(dateDécès).toEqual({ field: "dateDécès", label: "Date de décès (parmi les décédé·e·s)", known: 1, total: 2 });
  });

  it("omet les champs de décès quand personne n'est décédé", () => {
    const stats = computeCompleteness([p({ id: "a", vivant: true })]);
    expect(stats.some((s) => s.field === "dateDécès")).toBe(false);
    expect(stats.some((s) => s.field === "lieuDécès")).toBe(false);
  });
});
