import { describe, expect, it, beforeEach } from "vitest";
import { useTreeStore, getAncestorIds } from "./treeStore";

function reset() {
  useTreeStore.getState().newTree("Test");
}

describe("getAncestorIds", () => {
  beforeEach(reset);

  it("remonte parents et grands-parents, avec les conjoint·e·s de chaque génération", () => {
    const s = useTreeStore.getState();
    // arrière-grands-parents -> GP1, marié·e à GP2 -> Parent, marié·e à
    // Parent2 -> Moi.
    const gp1 = s.addRootPerson({ prénom: "GP1" });
    s.addParents(gp1, { prénom: "AGP1" }, { prénom: "AGP2" }, "mariage");
    const uGp = s.addSpouse(gp1, { prénom: "GP2" }, "mariage");
    const parent = s.addChildToUnion(uGp, { prénom: "Parent" }, "biologique");
    const uParents = s.addSpouse(parent, { prénom: "Parent2" }, "mariage");
    const moi = s.addChildToUnion(uParents, { prénom: "Moi" }, "biologique");

    const doc = useTreeStore.getState().doc;
    const ids = getAncestorIds(doc, moi);
    const names = ids.map((id) => doc.persons[id].prénom).sort();
    expect(names).toEqual(
      ["AGP1", "AGP2", "GP1", "GP2", "Parent", "Parent2"].sort()
    );
    // jamais la personne de départ elle-même
    expect(ids).not.toContain(moi);
  });

  it("ne boucle jamais à l'infini sur un mariage consanguin", () => {
    const s = useTreeStore.getState();
    const a = s.addRootPerson({ prénom: "A" });
    const b = s.addRootPerson({ prénom: "B" });
    const uAB = s.addSpouse(a, { existingId: b }, "mariage");
    const enfant = s.addChildToUnion(uAB, { prénom: "Enfant" }, "biologique");
    // "Enfant" épouse l'un de ses propres parents (cas pathologique, mais
    // ne doit jamais provoquer de boucle infinie).
    s.addSpouse(enfant, { existingId: a }, "mariage");

    const doc = useTreeStore.getState().doc;
    const start = performance.now();
    const ids = getAncestorIds(doc, enfant);
    expect(performance.now() - start).toBeLessThan(200);
    expect(new Set(ids).has(a)).toBe(true);
    expect(new Set(ids).has(b)).toBe(true);
  });

  it("retourne un tableau vide pour une personne sans parents connus", () => {
    const s = useTreeStore.getState();
    const id = s.addRootPerson({ prénom: "Isolé" });
    expect(getAncestorIds(useTreeStore.getState().doc, id)).toEqual([]);
  });
});

describe("markAncestorsDeceased", () => {
  beforeEach(reset);

  it("marque tous les ancêtres connus comme décédés, sans toucher la personne elle-même ni ses non-ancêtres", () => {
    const s = useTreeStore.getState();
    const moi = s.addRootPerson({ prénom: "Moi", vivant: true });
    s.addParents(moi, { prénom: "Papa" }, { prénom: "Maman" }, "mariage");
    const enfant = s.addChildToUnion(
      s.addSpouse(moi, { prénom: "Conjoint" }, "mariage"),
      { prénom: "MonEnfant" },
      "biologique"
    );

    s.markAncestorsDeceased(moi);

    const doc = useTreeStore.getState().doc;
    const byName = (n: string) => Object.values(doc.persons).find((p) => p.prénom === n)!;
    expect(byName("Papa").vivant).toBe(false);
    expect(byName("Maman").vivant).toBe(false);
    // la personne elle-même et sa descendance ne sont pas des ancêtres
    expect(byName("Moi").vivant).toBe(true);
    expect(doc.persons[enfant].vivant).toBe(true);
  });

  it("est annulable via l'historique (undo)", () => {
    const s = useTreeStore.getState();
    const moi = s.addRootPerson({ prénom: "Moi" });
    s.addParents(moi, { prénom: "Papa" }, null, "mariage");
    s.markAncestorsDeceased(moi);
    const papaId = Object.values(useTreeStore.getState().doc.persons).find(
      (p) => p.prénom === "Papa"
    )!.id;
    expect(useTreeStore.getState().doc.persons[papaId].vivant).toBe(false);
    useTreeStore.getState().undo();
    expect(useTreeStore.getState().doc.persons[papaId].vivant).toBe(true);
  });
});

describe("markBornBeforeAsDeceased", () => {
  beforeEach(reset);

  it("marque décédée toute personne vivante née avant le seuil, et renvoie le nombre concerné", () => {
    const s = useTreeStore.getState();
    const ancien = s.addRootPerson({ prénom: "Ancien", dateNaissance: "1900-01-01", vivant: true });
    const récent = s.addRootPerson({ prénom: "Récent", dateNaissance: "2000-01-01", vivant: true });
    const dejaDécédé = s.addRootPerson({ prénom: "DéjàDécédé", dateNaissance: "1850-01-01", vivant: false });

    const count = s.markBornBeforeAsDeceased(1950);

    expect(count).toBe(1);
    const doc = useTreeStore.getState().doc;
    expect(doc.persons[ancien].vivant).toBe(false);
    expect(doc.persons[récent].vivant).toBe(true);
    expect(doc.persons[dejaDécédé].vivant).toBe(false);
  });

  it("est annulable en une seule fois même pour plusieurs personnes", () => {
    const s = useTreeStore.getState();
    const a = s.addRootPerson({ prénom: "A", dateNaissance: "1900", vivant: true });
    const b = s.addRootPerson({ prénom: "B", dateNaissance: "1910", vivant: true });

    s.markBornBeforeAsDeceased(1950);
    expect(useTreeStore.getState().doc.persons[a].vivant).toBe(false);
    expect(useTreeStore.getState().doc.persons[b].vivant).toBe(false);

    useTreeStore.getState().undo();
    expect(useTreeStore.getState().doc.persons[a].vivant).toBe(true);
    expect(useTreeStore.getState().doc.persons[b].vivant).toBe(true);
  });

  it("ne crée aucune entrée d'historique quand personne n'est concerné", () => {
    const s = useTreeStore.getState();
    s.addRootPerson({ prénom: "Jeune", dateNaissance: "2000", vivant: true });
    const pastLength = useTreeStore.getState().past.length;

    const count = s.markBornBeforeAsDeceased(1950);

    expect(count).toBe(0);
    expect(useTreeStore.getState().past.length).toBe(pastLength);
  });
});

describe("renamePersons", () => {
  beforeEach(reset);

  it("réécrit le champ demandé pour toutes les personnes visées, en une seule fois côté historique", () => {
    const s = useTreeStore.getState();
    const a = s.addRootPerson({ prénom: "Jean", nom: "DUPONT" });
    const b = s.addRootPerson({ prénom: "Jean", nom: "dupont" });
    const c = s.addRootPerson({ prénom: "Jean", nom: "Martin" });

    s.renamePersons([a, b], "nom", "Dupont");

    const doc = useTreeStore.getState().doc;
    expect(doc.persons[a].nom).toBe("Dupont");
    expect(doc.persons[b].nom).toBe("Dupont");
    expect(doc.persons[c].nom).toBe("Martin");

    useTreeStore.getState().undo();
    expect(useTreeStore.getState().doc.persons[a].nom).toBe("DUPONT");
    expect(useTreeStore.getState().doc.persons[b].nom).toBe("dupont");
  });

  it("ne fait rien pour une liste vide", () => {
    const s = useTreeStore.getState();
    const pastLength = useTreeStore.getState().past.length;
    s.renamePersons([], "nom", "Dupont");
    expect(useTreeStore.getState().past.length).toBe(pastLength);
  });
});
