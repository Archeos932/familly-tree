import { describe, expect, it } from "vitest";
import { checkConsistency } from "./consistency";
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
  unionsInput: [string, string[], string[]?, Partial<Union>?][] = []
): Pick<TreeDoc, "persons" | "unions"> {
  const rec: Record<string, Person> = {};
  for (const person of persons) rec[person.id] = person;
  const unions: Record<string, Union> = {};
  for (const [id, partenaires, enfants = [], overrides = {}] of unionsInput) {
    unions[id] = {
      id,
      partenaires,
      type: "mariage",
      enfants: enfants.map((e) => ({ personId: e, lien: "biologique" })),
      ...overrides,
    };
    for (const cid of enfants) rec[cid].unionParentale = id;
  }
  return { persons: rec, unions };
}

function ids(issues: ReturnType<typeof checkConsistency>) {
  return issues.map((i) => i.id);
}

describe("checkConsistency - dates de la personne", () => {
  it("signale un décès antérieur à la naissance", () => {
    const doc = makeDoc([p({ id: "a", dateNaissance: "1950", dateDécès: "1940", vivant: false })]);
    const issues = checkConsistency(doc);
    expect(ids(issues)).toContain("deces-avant-naissance:a");
    expect(issues.find((i) => i.id === "deces-avant-naissance:a")!.severity).toBe("error");
  });

  it("signale une longévité excessive", () => {
    const doc = makeDoc([p({ id: "a", dateNaissance: "1800", dateDécès: "1950", vivant: false })]);
    expect(ids(checkConsistency(doc))).toContain("longevite-excessive:a");
  });

  it("ne signale rien pour une vie plausible", () => {
    const doc = makeDoc([p({ id: "a", dateNaissance: "1900", dateDécès: "1980", vivant: false })]);
    expect(checkConsistency(doc)).toEqual([]);
  });

  it("signale une personne vivante avec une date de décès renseignée", () => {
    const doc = makeDoc([p({ id: "a", vivant: true, dateDécès: "1990" })]);
    expect(ids(checkConsistency(doc))).toContain("vivant-avec-deces:a");
  });
});

describe("checkConsistency - unions", () => {
  it("signale une union qui finit avant d'avoir commencé", () => {
    const doc = makeDoc(
      [p({ id: "a" }), p({ id: "b" })],
      [["u1", ["a", "b"], [], { dateDébut: "1960", dateFin: "1950" }]]
    );
    expect(ids(checkConsistency(doc))).toContain("union-fin-avant-debut:u1");
  });

  it("signale une union commencée avant la naissance d'un des partenaires", () => {
    const doc = makeDoc(
      [p({ id: "a", dateNaissance: "1950" }), p({ id: "b", dateNaissance: "1920" })],
      [["u1", ["a", "b"], [], { dateDébut: "1940" }]]
    );
    const issues = checkConsistency(doc);
    expect(ids(issues)).toContain("union-avant-naissance:u1:a");
    expect(ids(issues)).not.toContain("union-avant-naissance:u1:b");
  });
});

describe("checkConsistency - filiation", () => {
  it("signale un enfant né avant l'un de ses parents", () => {
    const doc = makeDoc(
      [p({ id: "parent", dateNaissance: "1950" }), p({ id: "enfant", dateNaissance: "1940" })],
      [["u1", ["parent"], ["enfant"]]]
    );
    const issues = checkConsistency(doc);
    expect(ids(issues)).toContain("enfant-avant-parent:u1:enfant:parent");
    expect(issues.find((i) => i.id === "enfant-avant-parent:u1:enfant:parent")!.severity).toBe("error");
  });

  it("signale un parent très jeune (moins de 12 ans) à la naissance de l'enfant", () => {
    const doc = makeDoc(
      [p({ id: "parent", dateNaissance: "1950" }), p({ id: "enfant", dateNaissance: "1958" })],
      [["u1", ["parent"], ["enfant"]]]
    );
    expect(ids(checkConsistency(doc))).toContain("parent-tres-jeune:u1:enfant:parent");
  });

  it("signale un enfant né plus d'un an après le décès du parent", () => {
    const doc = makeDoc(
      [
        p({ id: "parent", dateNaissance: "1900", dateDécès: "1950", vivant: false }),
        p({ id: "enfant", dateNaissance: "1955" }),
      ],
      [["u1", ["parent"], ["enfant"]]]
    );
    expect(ids(checkConsistency(doc))).toContain("enfant-apres-deces-parent:u1:enfant:parent");
  });

  it("ne signale rien pour une filiation plausible", () => {
    const doc = makeDoc(
      [p({ id: "parent", dateNaissance: "1950" }), p({ id: "enfant", dateNaissance: "1980" })],
      [["u1", ["parent"], ["enfant"]]]
    );
    expect(checkConsistency(doc)).toEqual([]);
  });
});

describe("checkConsistency - jumeaux", () => {
  it("signale des jumeaux avec des années de naissance différentes", () => {
    const doc = makeDoc([
      p({ id: "a", dateNaissance: "1990", groupeJumeaux: "g1" }),
      p({ id: "b", dateNaissance: "1991", groupeJumeaux: "g1" }),
    ]);
    expect(ids(checkConsistency(doc)).some((i) => i.startsWith("jumeaux-annees-differentes"))).toBe(true);
  });

  it("ne signale rien pour des jumeaux nés la même année", () => {
    const doc = makeDoc([
      p({ id: "a", dateNaissance: "1990-01-01", groupeJumeaux: "g1" }),
      p({ id: "b", dateNaissance: "1990-06-01", groupeJumeaux: "g1" }),
    ]);
    expect(checkConsistency(doc)).toEqual([]);
  });
});
