import { describe, expect, it } from "vitest";
import { computeRelationship, type KinshipDoc } from "./kinship";
import type { Person, Sexe, Union } from "../types/model";

/** Construit un KinshipDoc cohérent (unionParentale + person.unions câblés,
 * comme le fait treeStore) à partir d'une liste de personnes et d'unions
 * [id, partenaires[], enfants[]]. */
function buildDoc(
  personsInput: { id: string; sexe?: Sexe }[],
  unionsInput: [string, string[], string[]?][]
): KinshipDoc {
  const persons: Record<string, Person> = {};
  for (const p of personsInput) {
    persons[p.id] = {
      id: p.id,
      prénom: p.id,
      nom: "Test",
      sexe: p.sexe ?? "inconnu",
      vivant: true,
      champsPersonnalisés: [],
      unions: [],
    };
  }
  const unions: Record<string, Union> = {};
  for (const [id, partenaires, enfants = []] of unionsInput) {
    unions[id] = { id, partenaires, type: "mariage", enfants: enfants.map((e) => ({ personId: e, lien: "biologique" })) };
    for (const pid of partenaires) persons[pid].unions.push(id);
    for (const cid of enfants) persons[cid].unionParentale = id;
  }
  return { persons, unions };
}

describe("computeRelationship - ligne directe", () => {
  it("identifie parent/enfant", () => {
    const doc = buildDoc(
      [{ id: "a", sexe: "M" }, { id: "b" }, { id: "c", sexe: "F" }],
      [["u1", ["a", "b"], ["c"]]]
    );
    expect(computeRelationship(doc, "a", "c")!.label).toBe("Enfant");
    expect(computeRelationship(doc, "c", "a")!.label).toBe("Père");
  });

  it("identifie grand-parent/petit-enfant et arrière-grand-parent", () => {
    const doc = buildDoc(
      [{ id: "gp", sexe: "F" }, { id: "gp2" }, { id: "p" }, { id: "p2" }, { id: "e" }],
      [
        ["u1", ["gp", "gp2"], ["p"]],
        ["u2", ["p", "p2"], ["e"]],
      ]
    );
    expect(computeRelationship(doc, "e", "gp")!.label).toBe("Grand-mère");
    expect(computeRelationship(doc, "gp", "e")!.label).toBe("Petit-enfant");
  });

  it("identifie l'arrière-arrière-grand-père (trois niveaux)", () => {
    const doc = buildDoc(
      [{ id: "aa", sexe: "M" }, { id: "aa2" }, { id: "a" }, { id: "a2" }, { id: "p" }, { id: "p2" }, { id: "e" }],
      [
        ["u1", ["aa", "aa2"], ["a"]],
        ["u2", ["a", "a2"], ["p"]],
        ["u3", ["p", "p2"], ["e"]],
      ]
    );
    expect(computeRelationship(doc, "e", "aa")!.label).toBe("Arrière-grand-père");
    expect(computeRelationship(doc, "aa", "e")!.label).toBe("Arrière-petit-enfant");
  });
});

describe("computeRelationship - fratrie", () => {
  it("distingue frère/sœur germain (mêmes deux parents)", () => {
    const doc = buildDoc(
      [{ id: "p1" }, { id: "p2" }, { id: "a", sexe: "M" }, { id: "b", sexe: "F" }],
      [["u1", ["p1", "p2"], ["a", "b"]]]
    );
    expect(computeRelationship(doc, "a", "b")!.label).toBe("Sœur");
    expect(computeRelationship(doc, "b", "a")!.label).toBe("Frère");
  });

  it("distingue demi-frère/demi-sœur (un seul parent commun)", () => {
    const doc = buildDoc(
      [{ id: "p1" }, { id: "p2" }, { id: "p3" }, { id: "a", sexe: "M" }, { id: "b", sexe: "F" }],
      [
        ["u1", ["p1", "p2"], ["a"]],
        ["u2", ["p1", "p3"], ["b"]],
      ]
    );
    expect(computeRelationship(doc, "a", "b")!.label).toBe("Demi-sœur");
    expect(computeRelationship(doc, "b", "a")!.label).toBe("Demi-frère");
  });
});

describe("computeRelationship - oncle/tante et neveu/nièce", () => {
  it("identifie oncle/tante et neveu/nièce directs", () => {
    const doc = buildDoc(
      [{ id: "gp1" }, { id: "gp2" }, { id: "parent" }, { id: "tante", sexe: "F" }, { id: "neveu", sexe: "M" }],
      [
        ["u1", ["gp1", "gp2"], ["parent", "tante"]],
        ["u2", ["parent"], ["neveu"]],
      ]
    );
    expect(computeRelationship(doc, "neveu", "tante")!.label).toBe("Tante");
    expect(computeRelationship(doc, "tante", "neveu")!.label).toBe("Neveu");
  });

  it("identifie grand-oncle/grand-tante et petit-neveu/petite-nièce", () => {
    const doc = buildDoc(
      [
        { id: "gp1" }, { id: "gp2" }, { id: "parent" }, { id: "grandTante", sexe: "F" },
        { id: "enfant" }, { id: "petiteNiece", sexe: "F" },
      ],
      [
        ["u1", ["gp1", "gp2"], ["parent", "grandTante"]],
        ["u2", ["parent"], ["enfant"]],
        ["u3", ["enfant"], ["petiteNiece"]],
      ]
    );
    expect(computeRelationship(doc, "petiteNiece", "grandTante")!.label).toBe("Grand-tante");
    expect(computeRelationship(doc, "grandTante", "petiteNiece")!.label).toBe("Petite-nièce");
  });
});

describe("computeRelationship - cousins", () => {
  it("identifie des cousins germains (même génération, ancêtre commun à 2 crans)", () => {
    const doc = buildDoc(
      [
        { id: "gp1" }, { id: "gp2" }, { id: "parentA" }, { id: "parentB" },
        { id: "cousA", sexe: "M" }, { id: "cousB", sexe: "F" },
      ],
      [
        ["u1", ["gp1", "gp2"], ["parentA", "parentB"]],
        ["u2", ["parentA"], ["cousA"]],
        ["u3", ["parentB"], ["cousB"]],
      ]
    );
    const r = computeRelationship(doc, "cousA", "cousB")!;
    expect(r.label).toBe("Cousine germaine");
    expect(r.detail).toMatch(/Ancêtre commun/);
  });

  it("identifie un cousin germain décalé d'une génération (cousin issu de germain croisé)", () => {
    const doc = buildDoc(
      [
        { id: "gp1" }, { id: "gp2" }, { id: "parentA" }, { id: "parentB" },
        { id: "cousA", sexe: "M" }, { id: "cousBparent" }, { id: "cousBenfant", sexe: "F" },
      ],
      [
        ["u1", ["gp1", "gp2"], ["parentA", "parentB"]],
        ["u2", ["parentA"], ["cousA"]],
        ["u3", ["parentB"], ["cousBparent"]],
        ["u4", ["cousBparent"], ["cousBenfant"]],
      ]
    );
    const r = computeRelationship(doc, "cousA", "cousBenfant")!;
    expect(r.label).toContain("Cousine germaine");
    expect(r.label).toContain("1 génération d'écart");
  });
});

describe("computeRelationship - conjoint et cas limites", () => {
  it("identifie un couple marié sans lien de sang connu", () => {
    const doc = buildDoc([{ id: "a", sexe: "M" }, { id: "b", sexe: "F" }], [["u1", ["a", "b"]]]);
    expect(computeRelationship(doc, "a", "b")!.label).toBe("Conjoint·e");
  });

  it("identifie un ex-conjoint (union de type divorce)", () => {
    const persons: Record<string, Person> = {
      a: { id: "a", prénom: "a", nom: "T", sexe: "M", vivant: true, champsPersonnalisés: [], unions: ["u1"] },
      b: { id: "b", prénom: "b", nom: "T", sexe: "F", vivant: true, champsPersonnalisés: [], unions: ["u1"] },
    };
    const unions: Record<string, Union> = {
      u1: { id: "u1", partenaires: ["a", "b"], type: "divorce", enfants: [] },
    };
    expect(computeRelationship({ persons, unions }, "a", "b")!.label).toBe("Ex-conjoint·e");
  });

  it("signale à la fois le mariage et le lien de sang pour un mariage entre cousins", () => {
    const doc = buildDoc(
      [
        { id: "gp1" }, { id: "gp2" }, { id: "parentA" }, { id: "parentB" },
        { id: "cousA", sexe: "M" }, { id: "cousB", sexe: "F" },
      ],
      [
        ["u1", ["gp1", "gp2"], ["parentA", "parentB"]],
        ["u2", ["parentA"], ["cousA"]],
        ["u3", ["parentB"], ["cousB"]],
        ["u4", ["cousA", "cousB"]],
      ]
    );
    const r = computeRelationship(doc, "cousA", "cousB")!;
    expect(r.label).toMatch(/Conjoint·e/);
    expect(r.label.toLowerCase()).toMatch(/cousine germaine/);
  });

  it("renvoie null pour la même personne", () => {
    const doc = buildDoc([{ id: "a" }], []);
    expect(computeRelationship(doc, "a", "a")).toBeNull();
  });

  it("signale l'absence de lien connu entre deux personnes sans ancêtre commun", () => {
    const doc = buildDoc([{ id: "a" }, { id: "b" }], []);
    expect(computeRelationship(doc, "a", "b")!.label).toMatch(/Aucun lien/);
  });

  it("ne boucle pas à l'infini sur un cycle de filiation pathologique", () => {
    const persons: Record<string, Person> = {
      a: { id: "a", prénom: "a", nom: "T", sexe: "M", vivant: true, champsPersonnalisés: [], unions: ["u1"], unionParentale: "u1" },
      b: { id: "b", prénom: "b", nom: "T", sexe: "F", vivant: true, champsPersonnalisés: [], unions: ["u1"] },
    };
    const unions: Record<string, Union> = {
      u1: { id: "u1", partenaires: ["a", "b"], type: "mariage", enfants: [{ personId: "a", lien: "biologique" }] },
    };
    const start = performance.now();
    const r = computeRelationship({ persons, unions }, "a", "b");
    expect(performance.now() - start).toBeLessThan(200);
    expect(r).not.toBeNull();
  });
});

describe("computeRelationship - chemin reconstruit", () => {
  it("reconstruit le chemin direct parent -> union -> enfant", () => {
    const doc = buildDoc(
      [{ id: "a", sexe: "M" }, { id: "b" }, { id: "c", sexe: "F" }],
      [["u1", ["a", "b"], ["c"]]]
    );
    const r = computeRelationship(doc, "a", "c")!;
    expect(r.path).toEqual({ personIds: ["a", "c"], unionIds: ["u1"] });
  });

  it("reconstruit le chemin le plus court entre deux cousins germains, en passant par l'ancêtre commun", () => {
    const doc = buildDoc(
      [
        { id: "gp1" }, { id: "gp2" }, { id: "parentA" }, { id: "parentB" },
        { id: "cousA", sexe: "M" }, { id: "cousB", sexe: "F" },
      ],
      [
        ["u1", ["gp1", "gp2"], ["parentA", "parentB"]],
        ["u2", ["parentA"], ["cousA"]],
        ["u3", ["parentB"], ["cousB"]],
      ]
    );
    const r = computeRelationship(doc, "cousA", "cousB")!;
    expect(r.path!.personIds).toEqual(["cousA", "parentA", "gp1", "parentB", "cousB"]);
    expect(r.path!.unionIds).toEqual(["u2", "u1", "u1", "u3"]);
    // le chemin part bien de cousA et arrive bien à cousB
    expect(r.path!.personIds[0]).toBe("cousA");
    expect(r.path!.personIds.at(-1)).toBe("cousB");
  });

  it("reconstruit un chemin conjugal direct (mariage sans lien de sang)", () => {
    const doc = buildDoc([{ id: "a", sexe: "M" }, { id: "b", sexe: "F" }], [["u1", ["a", "b"]]]);
    const r = computeRelationship(doc, "a", "b")!;
    expect(r.path).toEqual({ personIds: ["a", "b"], unionIds: ["u1"] });
  });

  it("n'a pas de chemin quand aucun lien n'est trouvé", () => {
    const doc = buildDoc([{ id: "a" }, { id: "b" }], []);
    const r = computeRelationship(doc, "a", "b")!;
    expect(r.path).toBeUndefined();
  });
});
