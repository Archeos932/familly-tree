import { describe, expect, it } from "vitest";
import { groupByBirthPlace } from "./geoStats";
import type { TreeDoc } from "../store/treeStore";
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

function makeDoc(persons: Person[]): Pick<TreeDoc, "persons"> {
  const rec: Record<string, Person> = {};
  for (const person of persons) rec[person.id] = person;
  return { persons: rec };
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
