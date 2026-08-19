import { describe, expect, it } from "vitest";
import { buildAscendanceGraph, buildDescendanceGraph } from "./subgraph";
import { person, union } from "../test/fixtures";
import type { TreeDoc } from "../store/treeStore";
import type { Person, Union } from "../types/model";

/** Construit un TreeDoc en dérivant les champs dénormalisés Person.unions /
 * Person.unionParentale depuis les unions fournies — comme le fait
 * réellement le store (subgraph.ts opère sur un TreeDoc du store, où ces
 * champs sont garantis cohérents, contrairement au moteur de layout pur
 * qui ne leur fait jamais confiance). */
function docFrom(persons: Person[], unions: Union[]): TreeDoc {
  const personsMap: Record<string, Person> = {};
  for (const p of persons) personsMap[p.id] = { ...p, unions: [], unionParentale: undefined };
  for (const u of unions) {
    for (const partnerId of u.partenaires) {
      personsMap[partnerId]?.unions.push(u.id);
    }
    for (const e of u.enfants) {
      if (personsMap[e.personId]) personsMap[e.personId].unionParentale = u.id;
    }
  }
  const unionsMap: Record<string, Union> = {};
  for (const u of unions) unionsMap[u.id] = u;
  return {
    meta: { titre: "test", crééLe: "", modifiéLe: "" },
    persons: personsMap,
    unions: unionsMap,
    vueParDéfaut: { mode: "arbre", zoom: 1, pan: { x: 0, y: 0 } },
  };
}

describe("buildAscendanceGraph", () => {
  it("inclut la fratrie de la personne focale (mêmes parents)", () => {
    const persons = [
      person("gp1"), person("gp2"),
      person("moi"), person("frere"), person("soeur"),
    ];
    const unions = [union("uParents", ["gp1", "gp2"], ["moi", "frere", "soeur"])];
    const doc = docFrom(persons, unions);
    const graph = buildAscendanceGraph(doc, "moi");
    const ids = graph.persons.map((p) => p.id).sort();
    expect(ids).toEqual(["frere", "gp1", "gp2", "moi", "soeur"].sort());
  });

  it("inclut la fratrie à chaque génération de la lignée (oncles/tantes)", () => {
    const persons = [
      person("aieul1"), person("aieul2"),
      person("parent"), person("oncle"), person("tante"),
      person("moi"),
    ];
    const unions = [
      union("uAieux", ["aieul1", "aieul2"], ["parent", "oncle", "tante"]),
      union("uParent", ["parent"], ["moi"]),
    ];
    const doc = docFrom(persons, unions);
    const graph = buildAscendanceGraph(doc, "moi");
    const ids = new Set(graph.persons.map((p) => p.id));
    expect(ids.has("oncle")).toBe(true);
    expect(ids.has("tante")).toBe(true);
    expect(ids.has("aieul1")).toBe(true);
    expect(ids.has("aieul2")).toBe(true);
  });

  it("ne redescend pas dans la descendance d'un frère/sœur", () => {
    const persons = [
      person("gp1"), person("gp2"),
      person("moi"), person("frere"),
      person("neveu"),
    ];
    const unions = [
      union("uParents", ["gp1", "gp2"], ["moi", "frere"]),
      union("uFrere", ["frere"], ["neveu"]),
    ];
    const doc = docFrom(persons, unions);
    const graph = buildAscendanceGraph(doc, "moi");
    const ids = new Set(graph.persons.map((p) => p.id));
    expect(ids.has("frere")).toBe(true);
    expect(ids.has("neveu")).toBe(false);
  });
});

describe("buildDescendanceGraph", () => {
  it("inclut toujours la fratrie de chaque descendant (déjà via l'union)", () => {
    const persons = [
      person("moi"), person("conjoint"),
      person("enfant1"), person("enfant2"),
    ];
    const unions = [union("uMoi", ["moi", "conjoint"], ["enfant1", "enfant2"])];
    const doc = docFrom(persons, unions);
    const graph = buildDescendanceGraph(doc, "moi");
    const ids = new Set(graph.persons.map((p) => p.id));
    expect(ids.has("enfant1")).toBe(true);
    expect(ids.has("enfant2")).toBe(true);
  });

  it("inclut la fratrie de la personne focale elle-même, avec les parents pour les relier", () => {
    const persons = [
      person("gp1"), person("gp2"),
      person("moi"), person("frere"), person("soeur"),
      person("monEnfant"),
    ];
    const unions = [
      union("uParents", ["gp1", "gp2"], ["moi", "frere", "soeur"]),
      union("uMoi", ["moi"], ["monEnfant"]),
    ];
    const doc = docFrom(persons, unions);
    const graph = buildDescendanceGraph(doc, "moi");
    const ids = new Set(graph.persons.map((p) => p.id));
    expect(ids.has("frere")).toBe(true);
    expect(ids.has("soeur")).toBe(true);
    expect(ids.has("gp1")).toBe(true);
    expect(ids.has("gp2")).toBe(true);
    expect(ids.has("monEnfant")).toBe(true);
    // l'union parentale est bien projetée avec ses parents pour que la
    // fratrie ne flotte pas sans lien visible
    const parentUnion = graph.unions.find((u) => u.id === "uParents")!;
    expect(parentUnion.partenaires.sort()).toEqual(["gp1", "gp2"]);
    expect(parentUnion.enfants.map((e) => e.personId).sort()).toEqual(
      ["frere", "moi", "soeur"].sort()
    );
  });

  it("ne remonte pas au-delà des parents directs (pas de grands-parents)", () => {
    const persons = [
      person("arriere1"), person("arriere2"),
      person("gp1"), person("gp2"),
      person("moi"),
    ];
    const unions = [
      union("uArriere", ["arriere1", "arriere2"], ["gp1"]),
      union("uParents", ["gp1", "gp2"], ["moi"]),
    ];
    const doc = docFrom(persons, unions);
    const graph = buildDescendanceGraph(doc, "moi");
    const ids = new Set(graph.persons.map((p) => p.id));
    expect(ids.has("gp1")).toBe(true);
    expect(ids.has("gp2")).toBe(true);
    expect(ids.has("arriere1")).toBe(false);
    expect(ids.has("arriere2")).toBe(false);
  });
});
