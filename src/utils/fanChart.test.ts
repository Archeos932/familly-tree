import { describe, expect, it } from "vitest";
import { buildFanChart, buildFanChartSlots, donutSegmentPath, sosaAngleRange } from "./fanChart";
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

describe("buildFanChart", () => {
  it("contient uniquement la personne centrale sans ascendance connue", () => {
    const doc = makeDoc([p({ id: "moi" })]);
    const nodes = buildFanChart(doc, "moi", 4);
    expect(nodes).toEqual([{ sosa: 1, personId: "moi", generation: 0 }]);
  });

  it("numérote le père en pair (2) et la mère en impair (3) d'après le sexe, même si l'ordre déclaré dit l'inverse", () => {
    const doc = makeDoc(
      [p({ id: "mere", sexe: "F" }), p({ id: "pere", sexe: "M" }), p({ id: "moi" })],
      [["u1", ["mere", "pere"], ["moi"]]] // mère déclarée en premier
    );
    const nodes = buildFanChart(doc, "moi", 1);
    expect(nodes).toContainEqual({ sosa: 2, personId: "pere", generation: 1 });
    expect(nodes).toContainEqual({ sosa: 3, personId: "mere", generation: 1 });
  });

  it("remonte sur plusieurs générations avec doublement Sosa correct", () => {
    const doc = makeDoc(
      [
        p({ id: "moi" }), p({ id: "pere" }), p({ id: "mere" }),
        p({ id: "gp" }), p({ id: "gm" }),
      ],
      [
        ["u1", ["pere", "mere"], ["moi"]],
        ["u2", ["gp", "gm"], ["pere"]],
      ]
    );
    const nodes = buildFanChart(doc, "moi", 2);
    const bySosa = new Map(nodes.map((n) => [n.sosa, n.personId]));
    expect(bySosa.get(1)).toBe("moi");
    expect(bySosa.get(2)).toBe("pere");
    expect(bySosa.get(3)).toBe("mere");
    expect(bySosa.get(4)).toBe("gp"); // père du père
    expect(bySosa.get(5)).toBe("gm"); // mère du père
  });

  it("s'arrête à la génération demandée sans planter au-delà", () => {
    const doc = makeDoc(
      [p({ id: "moi" }), p({ id: "pere" })],
      [["u1", ["pere"], ["moi"]]]
    );
    const nodes = buildFanChart(doc, "moi", 0);
    expect(nodes).toEqual([{ sosa: 1, personId: "moi", generation: 0 }]);
  });

  it("ne boucle pas à l'infini sur un mariage consanguin (même ancêtre à deux numéros Sosa)", () => {
    const doc = makeDoc(
      [
        p({ id: "ancetre1" }), p({ id: "ancetre2" }),
        p({ id: "parentA" }), p({ id: "parentB" }),
        p({ id: "moi" }),
      ],
      [
        ["uAncetres", ["ancetre1", "ancetre2"], ["parentA", "parentB"]],
        ["uMoi", ["parentA", "parentB"], ["moi"]],
      ]
    );
    const start = performance.now();
    const nodes = buildFanChart(doc, "moi", 5);
    expect(performance.now() - start).toBeLessThan(500);
    // ancetre1/ancetre2 apparaissent chacun à deux numéros Sosa distincts
    const ancetre1Sosas = nodes.filter((n) => n.personId === "ancetre1").map((n) => n.sosa);
    expect(ancetre1Sosas.length).toBe(2);
  });
});

describe("buildFanChartSlots", () => {
  it("ajoute des cases vides pour les parents inconnus d'une personne sans ascendance", () => {
    const doc = makeDoc([p({ id: "moi" })]);
    const slots = buildFanChartSlots(doc, "moi", 3);
    // génération 1 (parents) : deux cases vides
    expect(slots.filter((s) => s.generation === 1 && !s.known).map((s) => s.sosa).sort()).toEqual([2, 3]);
    // aucune case (vide ou connue) au-delà : la cascade s'arrête au premier cran manquant
    expect(slots.some((s) => s.generation >= 2)).toBe(false);
  });

  it("n'ajoute des cases vides qu'au premier cran manquant d'une branche, jamais en cascade", () => {
    const doc = makeDoc(
      [p({ id: "moi" }), p({ id: "pere" }), p({ id: "mere" })],
      [["u1", ["pere", "mere"], ["moi"]]]
    );
    const slots = buildFanChartSlots(doc, "moi", 3);
    const known = slots.filter((s) => s.known).map((s) => s.sosa).sort((a, b) => a - b);
    expect(known).toEqual([1, 2, 3]);
    // grands-parents (génération 2) inconnus : 4 cases vides, une par grand-parent
    const gen2Empty = slots.filter((s) => s.generation === 2 && !s.known).map((s) => s.sosa).sort((a, b) => a - b);
    expect(gen2Empty).toEqual([4, 5, 6, 7]);
    // génération 3 : rien du tout (ni connu ni vide), la cascade ne continue pas
    expect(slots.some((s) => s.generation === 3)).toBe(false);
  });

  it("ne met pas de case vide là où l'ancêtre est effectivement connu", () => {
    const doc = makeDoc(
      [p({ id: "moi" }), p({ id: "pere" }), p({ id: "mere" })],
      [["u1", ["pere", "mere"], ["moi"]]]
    );
    const slots = buildFanChartSlots(doc, "moi", 1);
    expect(slots.every((s) => s.known)).toBe(true);
  });
});

describe("sosaAngleRange", () => {
  it("découpe le cercle en deux moitiés égales pour père (pair) et mère (impaire)", () => {
    expect(sosaAngleRange(2)).toEqual([90, 270]);
    expect(sosaAngleRange(3)).toEqual([270, 450]);
  });

  it("subdivise récursivement chaque moitié en quarts cohérents", () => {
    expect(sosaAngleRange(4)).toEqual([90, 180]);
    expect(sosaAngleRange(5)).toEqual([180, 270]);
    expect(sosaAngleRange(6)).toEqual([270, 360]);
    expect(sosaAngleRange(7)).toEqual([360, 450]);
  });

  it("les deux moitiés d'un même parent couvrent exactement sa propre plage sans trou ni chevauchement", () => {
    for (const sosa of [2, 3, 4, 5, 6, 7]) {
      const [start, end] = sosaAngleRange(sosa);
      const [childStart, childEnd] = sosaAngleRange(sosa * 2);
      const [childStart2, childEnd2] = sosaAngleRange(sosa * 2 + 1);
      expect(childStart).toBe(start);
      expect(childEnd).toBe((start + end) / 2);
      expect(childStart2).toBe((start + end) / 2);
      expect(childEnd2).toBe(end);
    }
  });
});

describe("donutSegmentPath", () => {
  it("produit un tracé fermé non vide", () => {
    const d = donutSegmentPath(0, 0, 10, 20, 90, 270);
    expect(d.startsWith("M")).toBe(true);
    expect(d.endsWith("Z")).toBe(true);
    expect(d).toContain("A 20 20");
    expect(d).toContain("A 10 10");
  });

  it("utilise le grand arc (large-arc-flag=1) au-delà de 180°", () => {
    const d = donutSegmentPath(0, 0, 10, 20, 0, 200);
    expect(d).toMatch(/A 20 20 0 1 1/);
  });

  it("trace un simple secteur (pas d'anneau) quand le rayon intérieur est nul", () => {
    const d = donutSegmentPath(5, 5, 0, 10, 0, 90);
    expect(d.startsWith("M 5 5")).toBe(true);
  });
});
