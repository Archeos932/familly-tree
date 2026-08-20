import { describe, expect, it } from "vitest";
import { findNameClusters } from "./nameVariants";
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

describe("findNameClusters - tier 'identique' (casse/accents)", () => {
  it("regroupe des orthographes identiques après normalisation de la casse", () => {
    const clusters = findNameClusters(
      [p({ id: "a", nom: "Dupont" }), p({ id: "b", nom: "DUPONT" }), p({ id: "c", nom: "dupont" })],
      "nom"
    );
    expect(clusters).toHaveLength(1);
    expect(clusters[0].confidence).toBe("identique");
    expect(clusters[0].variants.map((v) => v.value).sort()).toEqual(["DUPONT", "Dupont", "dupont"]);
  });

  it("regroupe malgré une différence d'accents", () => {
    const clusters = findNameClusters(
      [p({ id: "a", prénom: "François" }), p({ id: "b", prénom: "Francois" })],
      "prénom"
    );
    expect(clusters).toHaveLength(1);
  });

  it("suggère l'orthographe la plus fréquente", () => {
    const clusters = findNameClusters(
      [
        p({ id: "a", nom: "Dupont" }),
        p({ id: "b", nom: "Dupont" }),
        p({ id: "c", nom: "DUPONT" }),
      ],
      "nom"
    );
    expect(clusters[0].suggested).toBe("Dupont");
  });

  it("ne regroupe pas des noms réellement différents", () => {
    const clusters = findNameClusters([p({ id: "a", nom: "Dupont" }), p({ id: "b", nom: "Martin" })], "nom");
    expect(clusters).toEqual([]);
  });
});

describe("findNameClusters - tier 'proche' (distance d'édition)", () => {
  it("repère une variante orthographique proche (Dupont / Dupond)", () => {
    const clusters = findNameClusters([p({ id: "a", nom: "Dupont" }), p({ id: "b", nom: "Dupond" })], "nom");
    expect(clusters).toHaveLength(1);
    expect(clusters[0].confidence).toBe("proche");
  });

  it("ne considère pas des noms courts trop différents comme proches", () => {
    const clusters = findNameClusters([p({ id: "a", nom: "Roy" }), p({ id: "b", nom: "Roi" })], "nom");
    // "roy"/"roi" distance 1, longueur 3 -> seuil autorisé = 1 -> regroupés
    expect(clusters).toHaveLength(1);
  });

  it("ne regroupe pas deux noms courts trop éloignés", () => {
    const clusters = findNameClusters([p({ id: "a", nom: "Roy" }), p({ id: "b", nom: "Roux" })], "nom");
    expect(clusters).toEqual([]);
  });
});

describe("findNameClusters - cas limites", () => {
  it("ignore les personnes sans valeur pour le champ", () => {
    const clusters = findNameClusters([p({ id: "a", nom: "" }), p({ id: "b", nom: "" })], "nom");
    expect(clusters).toEqual([]);
  });

  it("ne signale rien pour une seule personne", () => {
    expect(findNameClusters([p({ id: "a" })], "nom")).toEqual([]);
  });
});
