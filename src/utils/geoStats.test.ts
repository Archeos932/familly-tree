import { describe, expect, it } from "vitest";
import {
  buildLifePaths,
  buildMigrationEdges,
  computeClusterBounds,
  generationColor,
  groupByBirthPlace,
  groupByDeathPlace,
  radiusFor,
  toAncestorGenerations,
} from "./geoStats";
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

function makeDoc(
  persons: Person[],
  unionsInput: [string, string[], string[]?][] = []
): Pick<TreeDoc, "persons" | "unions"> {
  const rec: Record<string, Person> = {};
  for (const person of persons) rec[person.id] = person;
  const unions: Record<string, Union> = {};
  for (const [id, partenaires, enfants = []] of unionsInput) {
    unions[id] = {
      id,
      partenaires,
      type: "mariage",
      enfants: enfants.map((e) => ({ personId: e, lien: "biologique" })),
    };
    for (const cid of enfants) rec[cid].unionParentale = id;
  }
  return { persons: rec, unions };
}

describe("groupByBirthPlace", () => {
  it("regroupe les personnes par lieu de naissance et trie par effectif décroissant", () => {
    const doc = makeDoc([
      p({ id: "a", lieuNaissance: "Paris" }),
      p({ id: "b", lieuNaissance: "Paris" }),
      p({ id: "c", lieuNaissance: "Lyon" }),
    ]);
    const groups = groupByBirthPlace(doc);
    expect(groups).toEqual([
      { place: "Paris", personIds: ["a", "b"] },
      { place: "Lyon", personIds: ["c"] },
    ]);
  });

  it("ignore les personnes sans lieu de naissance renseigné", () => {
    const doc = makeDoc([p({ id: "a" }), p({ id: "b", lieuNaissance: "  " })]);
    expect(groupByBirthPlace(doc)).toEqual([]);
  });
});

describe("groupByDeathPlace", () => {
  it("regroupe les personnes par lieu de décès, indépendamment du lieu de naissance", () => {
    const doc = makeDoc([
      p({ id: "a", lieuNaissance: "Paris", lieuDécès: "Marseille" }),
      p({ id: "b", lieuNaissance: "Lyon", lieuDécès: "Marseille" }),
    ]);
    expect(groupByDeathPlace(doc)).toEqual([{ place: "Marseille", personIds: ["a", "b"] }]);
  });

  it("ignore les personnes sans lieu de décès renseigné", () => {
    const doc = makeDoc([p({ id: "a", vivant: true })]);
    expect(groupByDeathPlace(doc)).toEqual([]);
  });
});

describe("buildMigrationEdges", () => {
  it("relie le lieu de naissance d'un parent à celui de son enfant quand ils diffèrent", () => {
    const doc = makeDoc(
      [
        p({ id: "parent", lieuNaissance: "Lyon" }),
        p({ id: "enfant", lieuNaissance: "Paris" }),
      ],
      [["u1", ["parent"], ["enfant"]]]
    );
    const geocoded = new Map([
      ["Lyon", { lat: 45.76, lon: 4.84 }],
      ["Paris", { lat: 48.85, lon: 2.35 }],
    ]);
    const edges = buildMigrationEdges(doc, geocoded);
    expect(edges).toHaveLength(1);
    expect(edges[0]).toMatchObject({ fromPlace: "Lyon", toPlace: "Paris", childId: "enfant" });
  });

  it("ne crée aucun trajet quand parent et enfant sont nés au même endroit", () => {
    const doc = makeDoc(
      [p({ id: "parent", lieuNaissance: "Lyon" }), p({ id: "enfant", lieuNaissance: "Lyon" })],
      [["u1", ["parent"], ["enfant"]]]
    );
    const geocoded = new Map([["Lyon", { lat: 45.76, lon: 4.84 }]]);
    expect(buildMigrationEdges(doc, geocoded)).toEqual([]);
  });

  it("ignore les lieux non (encore) géolocalisés", () => {
    const doc = makeDoc(
      [p({ id: "parent", lieuNaissance: "Lyon" }), p({ id: "enfant", lieuNaissance: "Paris" })],
      [["u1", ["parent"], ["enfant"]]]
    );
    expect(buildMigrationEdges(doc, new Map())).toEqual([]);
  });

  it("crée deux trajets quand les deux parents sont nés dans des lieux différents de l'enfant", () => {
    const doc = makeDoc(
      [
        p({ id: "pere", lieuNaissance: "Lyon" }),
        p({ id: "mere", lieuNaissance: "Madrid" }),
        p({ id: "enfant", lieuNaissance: "Paris" }),
      ],
      [["u1", ["pere", "mere"], ["enfant"]]]
    );
    const geocoded = new Map([
      ["Lyon", { lat: 45.76, lon: 4.84 }],
      ["Madrid", { lat: 40.42, lon: -3.7 }],
      ["Paris", { lat: 48.85, lon: 2.35 }],
    ]);
    expect(buildMigrationEdges(doc, geocoded)).toHaveLength(2);
  });
});

describe("computeClusterBounds", () => {
  it("renvoie null pour une liste vide", () => {
    expect(computeClusterBounds([])).toBeNull();
  });

  it("centre la fenêtre sur le point unique avec une taille minimale non dégénérée", () => {
    const bounds = computeClusterBounds([{ lat: 48.85, lon: 2.35, weight: 5 }])!;
    expect(bounds.minLat).toBeLessThan(48.85);
    expect(bounds.maxLat).toBeGreaterThan(48.85);
    expect(bounds.minLon).toBeLessThan(2.35);
    expect(bounds.maxLon).toBeGreaterThan(2.35);
  });

  it("n'est pas dilué par un unique point très éloigné d'un gros cluster", () => {
    const cluster = Array.from({ length: 50 }, () => ({ lat: 48.85, lon: 2.35, weight: 1 }));
    const outlier = { lat: -34.6, lon: -58.4, weight: 1 }; // Buenos Aires
    const bounds = computeClusterBounds([...cluster, outlier])!;
    // le cadrage doit rester centré sur Paris, pas s'étirer jusqu'en Argentine
    expect(bounds.minLat).toBeGreaterThan(0);
    expect(bounds.minLon).toBeGreaterThan(-50);
  });
});

describe("generationColor", () => {
  it("renvoie une couleur intermédiaire quand min === max", () => {
    expect(generationColor(3, 3, 3)).toMatch(/^hsl\(120 /);
  });

  it("varie entre le rouge (génération 0, récente) et le bleu (génération élevée, ancienne)", () => {
    const recentColor = generationColor(0, 0, 10);
    const oldColor = generationColor(10, 0, 10);
    expect(recentColor).toMatch(/^hsl\(20 /);
    expect(oldColor).toMatch(/^hsl\(220 /);
  });
});

describe("toAncestorGenerations", () => {
  it("inverse la numérotation : la rangée la plus basse devient 0, ça augmente en remontant", () => {
    const structural = new Map([
      ["racine", 0],
      ["enfant", 1],
      ["petitEnfant", 2],
    ]);
    const result = toAncestorGenerations(structural, 3);
    expect(result.get("petitEnfant")).toBe(0); // le plus récent = G0
    expect(result.get("enfant")).toBe(1);
    expect(result.get("racine")).toBe(2); // l'ancêtre le plus ancien = génération la plus haute
  });
});

describe("buildLifePaths", () => {
  it("relie le lieu de naissance au lieu de décès quand ils diffèrent et sont géolocalisés", () => {
    const doc = makeDoc([p({ id: "a", lieuNaissance: "Lyon", lieuDécès: "Paris" })]);
    const geocoded = new Map([
      ["Lyon", { lat: 45.76, lon: 4.84 }],
      ["Paris", { lat: 48.85, lon: 2.35 }],
    ]);
    const edges = buildLifePaths(doc, geocoded);
    expect(edges).toHaveLength(1);
    expect(edges[0]).toMatchObject({ fromPlace: "Lyon", toPlace: "Paris", childId: "a" });
  });

  it("ne crée aucun trajet quand naissance et décès sont au même endroit", () => {
    const doc = makeDoc([p({ id: "a", lieuNaissance: "Lyon", lieuDécès: "Lyon" })]);
    const geocoded = new Map([["Lyon", { lat: 45.76, lon: 4.84 }]]);
    expect(buildLifePaths(doc, geocoded)).toEqual([]);
  });

  it("ignore les personnes sans lieu de décès (encore vivantes) ou sans lieu de naissance connu", () => {
    const doc = makeDoc([
      p({ id: "vivant", lieuNaissance: "Lyon", vivant: true }),
      p({ id: "sansNaissance", lieuDécès: "Paris", vivant: false }),
    ]);
    const geocoded = new Map([
      ["Lyon", { lat: 45.76, lon: 4.84 }],
      ["Paris", { lat: 48.85, lon: 2.35 }],
    ]);
    expect(buildLifePaths(doc, geocoded)).toEqual([]);
  });
});

describe("radiusFor", () => {
  it("croît avec l'effectif sans jamais dépasser le plafond", () => {
    expect(radiusFor(1)).toBeLessThan(radiusFor(10));
    expect(radiusFor(10)).toBeLessThan(radiusFor(1000));
    expect(radiusFor(1000)).toBeLessThanOrEqual(18);
  });
});
