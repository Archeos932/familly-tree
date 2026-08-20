import { describe, expect, it } from "vitest";
import { buildFamilySheet } from "./familySheet";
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
    for (const pid of partenaires) rec[pid].unions.push(id);
    for (const cid of enfants) rec[cid].unionParentale = id;
  }
  return { persons: rec, unions };
}

describe("buildFamilySheet", () => {
  it("renvoie null pour une personne inconnue", () => {
    expect(buildFamilySheet(makeDoc([]), "absent")).toBeNull();
  });

  it("rassemble les parents et une union avec enfants triés par date de naissance", () => {
    const doc = makeDoc(
      [
        p({ id: "gp1" }), p({ id: "gp2" }),
        p({ id: "moi" }),
        p({ id: "conjoint" }),
        p({ id: "enfant2", dateNaissance: "1985" }),
        p({ id: "enfant1", dateNaissance: "1980" }),
      ],
      [
        ["uParents", ["gp1", "gp2"], ["moi"]],
        ["uMoi", ["moi", "conjoint"], ["enfant2", "enfant1"]],
      ]
    );
    const sheet = buildFamilySheet(doc, "moi")!;
    expect(sheet.parents.map((p) => p.id)).toEqual(["gp1", "gp2"]);
    expect(sheet.unions).toHaveLength(1);
    expect(sheet.unions[0].spouse?.id).toBe("conjoint");
    expect(sheet.unions[0].children.map((c) => c.id)).toEqual(["enfant1", "enfant2"]);
  });

  it("gère une union parent unique (spouse = null)", () => {
    const doc = makeDoc([p({ id: "solo" }), p({ id: "enfant" })], [["u1", ["solo"], ["enfant"]]]);
    const sheet = buildFamilySheet(doc, "solo")!;
    expect(sheet.unions[0].spouse).toBeNull();
    expect(sheet.unions[0].children.map((c) => c.id)).toEqual(["enfant"]);
  });

  it("renvoie une liste de parents vide quand ils sont inconnus", () => {
    const doc = makeDoc([p({ id: "a" })]);
    expect(buildFamilySheet(doc, "a")!.parents).toEqual([]);
  });
});
