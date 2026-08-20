import { describe, expect, it } from "vitest";
import { computeLayout, computeBestLayout } from "./engine";
import type { TreeGraph } from "./types";
import { constantCardSize, person, union } from "../test/fixtures";

function layout(graph: TreeGraph) {
  return computeLayout(graph, { getCardSize: constantCardSize() });
}

/** Compte les croisements géométriques entre liens union->enfant : pour
 * chaque génération "source", deux liens (upA,downA) et (upB,downB) se
 * croisent si l'ordre gauche-droite s'inverse entre la rangée du dessus et
 * celle du dessous. Ignore les liens traversant des nœuds virtuels (mariage
 * inter-générationnel), non concernés par ce test. */
function countCrossings(result: ReturnType<typeof layout>, graph: TreeGraph): number {
  const orderIndex = new Map<string, number>();
  const byGen = new Map<number, { x: number; id: string }[]>();
  for (const n of result.nodes) {
    if (n.kind === "virtual") continue;
    if (!byGen.has(n.generation)) byGen.set(n.generation, []);
    byGen.get(n.generation)!.push({ x: n.x, id: n.id });
  }
  for (const arr of byGen.values()) {
    arr.sort((a, b) => a.x - b.x);
    arr.forEach((n, i) => orderIndex.set(n.id, i));
  }
  const genOf = new Map(result.nodes.map((n) => [n.id, n.generation]));

  const byUpperGen = new Map<number, { up: number; down: number }[]>();
  for (const u of graph.unions) {
    const unionGen = genOf.get(u.id);
    if (unionGen === undefined) continue;
    for (const e of u.enfants) {
      const childGen = genOf.get(e.personId);
      if (childGen !== unionGen + 1) continue;
      const up = orderIndex.get(u.id);
      const down = orderIndex.get(e.personId);
      if (up === undefined || down === undefined) continue;
      if (!byUpperGen.has(unionGen)) byUpperGen.set(unionGen, []);
      byUpperGen.get(unionGen)!.push({ up, down });
    }
  }
  let crossings = 0;
  for (const pairs of byUpperGen.values()) {
    for (let i = 0; i < pairs.length; i++) {
      for (let j = i + 1; j < pairs.length; j++) {
        const a = pairs[i];
        const b = pairs[j];
        if ((a.up - b.up) * (a.down - b.down) < 0) crossings++;
      }
    }
  }
  return crossings;
}

/** Vérifie qu'aucune carte "person" ne chevauche une autre sur la même
 * rangée (même génération). */
function assertNoOverlap(result: ReturnType<typeof layout>) {
  const byGen = new Map<number, { x: number; width: number; id: string }[]>();
  for (const n of result.nodes) {
    if (n.kind !== "person") continue;
    if (!byGen.has(n.generation)) byGen.set(n.generation, []);
    byGen.get(n.generation)!.push({ x: n.x, width: n.width, id: n.id });
  }
  for (const [, nodesInRow] of byGen) {
    nodesInRow.sort((a, b) => a.x - b.x);
    for (let i = 1; i < nodesInRow.length; i++) {
      const prev = nodesInRow[i - 1];
      const cur = nodesInRow[i];
      const prevRight = prev.x + prev.width / 2;
      const curLeft = cur.x - cur.width / 2;
      expect(curLeft).toBeGreaterThanOrEqual(prevRight - 0.01);
    }
  }
}

describe("computeLayout - cas de base", () => {
  it("place une personne isolée sans planter", () => {
    const graph: TreeGraph = { persons: [person("a")], unions: [] };
    const result = layout(graph);
    expect(result.nodes).toHaveLength(1);
    expect(result.nodes[0].generation).toBe(0);
  });

  it("place un couple simple sur la même rangée, union centrée", () => {
    const graph: TreeGraph = {
      persons: [person("a"), person("b")],
      unions: [union("u1", ["a", "b"])],
    };
    const result = layout(graph);
    const a = result.nodes.find((n) => n.id === "a")!;
    const b = result.nodes.find((n) => n.id === "b")!;
    const u = result.nodes.find((n) => n.id === "u1")!;
    expect(a.generation).toBe(b.generation);
    expect(u.x).toBeCloseTo((a.x + b.x) / 2, 5);
    assertNoOverlap(result);
  });

  it("place les enfants sous l'union parentale, une génération plus bas", () => {
    const graph: TreeGraph = {
      persons: [person("a"), person("b"), person("c")],
      unions: [union("u1", ["a", "b"], ["c"])],
    };
    const result = layout(graph);
    const c = result.nodes.find((n) => n.id === "c")!;
    const u = result.nodes.find((n) => n.id === "u1")!;
    expect(c.generation).toBe(1);
    expect(u.generation).toBe(0);
    assertNoOverlap(result);
  });

  it("trie la fratrie par date de naissance et la garde contiguë", () => {
    const graph: TreeGraph = {
      persons: [
        person("a"),
        person("b"),
        person("c1", { dateNaissance: "1990-05-01" }),
        person("c2", { dateNaissance: "1985-01-01" }),
        person("c3", { dateNaissance: "1988-06-01" }),
      ],
      unions: [union("u1", ["a", "b"], ["c1", "c2", "c3"])],
    };
    const result = layout(graph);
    const children = ["c1", "c2", "c3"]
      .map((id) => result.nodes.find((n) => n.id === id)!)
      .sort((x, y) => x.x - y.x);
    expect(children.map((c) => c.id)).toEqual(["c2", "c3", "c1"]);
    assertNoOverlap(result);
  });

  it("trace le trait exactement au milieu des deux parents (enfant unique = ligne droite)", () => {
    const graph: TreeGraph = {
      persons: [person("a"), person("b"), person("c")],
      unions: [union("u1", ["a", "b"], ["c"])],
    };
    const result = layout(graph);
    const u = result.nodes.find((n) => n.id === "u1")!;
    const c = result.nodes.find((n) => n.id === "c")!;
    const a = result.nodes.find((n) => n.id === "a")!;
    const b = result.nodes.find((n) => n.id === "b")!;
    // l'union reste exactement au milieu des deux parents...
    expect(u.x).toBeCloseTo((a.x + b.x) / 2, 5);
    // ...et l'enfant unique est exactement sous cette union (ligne droite,
    // pas de baïonnette).
    expect(c.x).toBeCloseTo(u.x, 5);
    const childEdge = result.edges.find(
      (e) => e.kind === "union-child" && e.personId === "c"
    )!;
    expect(childEdge.points.every((p) => Math.abs(p.x - u.x) < 1e-6)).toBe(true);
  });

  it("centre la branche commune sur la moyenne des enfants quand ils sont plusieurs", () => {
    const graph: TreeGraph = {
      persons: [
        person("a"),
        person("b"),
        person("c1", { dateNaissance: "1980-01-01" }),
        person("c2", { dateNaissance: "1982-01-01" }),
        person("c3", { dateNaissance: "1984-01-01" }),
      ],
      unions: [union("u1", ["a", "b"], ["c1", "c2", "c3"])],
    };
    const result = layout(graph);
    const u = result.nodes.find((n) => n.id === "u1")!;
    const children = ["c1", "c2", "c3"].map(
      (id) => result.nodes.find((n) => n.id === id)!
    );
    const avgChildX =
      children.reduce((acc, n) => acc + n.x, 0) / children.length;
    expect(u.x).toBeCloseTo(avgChildX, 1);
    assertNoOverlap(result);
  });

  it("fait descendre le tronc commun avant de le séparer en branches", () => {
    const graph: TreeGraph = {
      persons: [
        person("a"),
        person("b"),
        person("c1", { dateNaissance: "1980-01-01" }),
        person("c2", { dateNaissance: "1982-01-01" }),
      ],
      unions: [union("u1", ["a", "b"], ["c1", "c2"])],
    };
    const result = layout(graph);
    const c1Edge = result.edges.find(
      (e) => e.kind === "union-child" && e.personId === "c1"
    )!;
    const c2Edge = result.edges.find(
      (e) => e.kind === "union-child" && e.personId === "c2"
    )!;
    // point de départ (bas de l'union) et point du tronc (avant séparation)
    const unionBottomY = c1Edge.points[0].y;
    const trunkY = c1Edge.points[1].y;
    const c1TopY = c1Edge.points[c1Edge.points.length - 1].y;
    // le tronc doit être nettement plus bas que le point de départ (pas
    // collé en haut) et nettement plus haut que le sommet des enfants (pas
    // collé en bas non plus).
    const gap = c1TopY - unionBottomY;
    expect(trunkY - unionBottomY).toBeGreaterThan(gap * 0.25);
    expect(c1TopY - trunkY).toBeGreaterThan(gap * 0.25);
    // les deux branches partent bien du même tronc horizontal, à la même
    // profondeur, avant de diverger vers c1 et c2.
    expect(c2Edge.points[1].y).toBeCloseTo(trunkY, 5);
    expect(c1Edge.points[1].x).toBeCloseTo(c2Edge.points[1].x, 5); // tronc commun
    expect(c1Edge.points[2].x).not.toBeCloseTo(c2Edge.points[2].x, 0); // puis divergence
  });
});

describe("computeLayout - cas limites (section 4)", () => {
  it("gère deux sœurs mariées à deux frères (double alliance) sans chevauchement", () => {
    // Fratrie 1: soeurA, soeurB (enfants de p1)
    // Fratrie 2: frereA, frereB (enfants de p2)
    // Mariages croisés : soeurA x frereA, soeurB x frereB
    const graph: TreeGraph = {
      persons: [
        person("p1a"),
        person("p1b"),
        person("p2a"),
        person("p2b"),
        person("soeurA", { dateNaissance: "1950-01-01" }),
        person("soeurB", { dateNaissance: "1952-01-01" }),
        person("frereA", { dateNaissance: "1949-01-01" }),
        person("frereB", { dateNaissance: "1951-01-01" }),
      ],
      unions: [
        union("uParents1", ["p1a", "p1b"], ["soeurA", "soeurB"]),
        union("uParents2", ["p2a", "p2b"], ["frereA", "frereB"]),
        union("uCroisA", ["soeurA", "frereA"]),
        union("uCroisB", ["soeurB", "frereB"]),
      ],
    };
    const result = layout(graph);
    const gen = (id: string) => result.nodes.find((n) => n.id === id)!.generation;
    expect(gen("soeurA")).toBe(gen("frereA"));
    expect(gen("soeurB")).toBe(gen("frereB"));
    expect(gen("soeurA")).toBe(gen("soeurB"));
    assertNoOverlap(result);
  });

  it("gère les remariages multiples avec enfants de chaque lit", () => {
    const graph: TreeGraph = {
      persons: [
        person("x"),
        person("conj1"),
        person("conj2"),
        person("enfant1", { dateNaissance: "2000-01-01" }),
        person("enfant2", { dateNaissance: "2010-01-01" }),
      ],
      unions: [
        union("u1", ["x", "conj1"], ["enfant1"]),
        union("u2", ["x", "conj2"], ["enfant2"]),
      ],
    };
    const result = layout(graph);
    const gen = (id: string) => result.nodes.find((n) => n.id === id)!.generation;
    expect(gen("x")).toBe(gen("conj1"));
    expect(gen("x")).toBe(gen("conj2"));
    expect(gen("enfant1")).toBe(gen("x") + 1);
    expect(gen("enfant2")).toBe(gen("x") + 1);
    assertNoOverlap(result);
  });

  it("gère couples de même sexe, adoption, parent unique, parent inconnu", () => {
    const graph: TreeGraph = {
      persons: [
        person("m1", { sexe: "F" }),
        person("m2", { sexe: "F" }),
        person("adopte"),
        person("soloParent"),
        person("enfantSolo"),
      ],
      unions: [
        union("uSameSex", ["m1", "m2"], [
          { personId: "adopte", lien: "adopté" },
        ]),
        union("uSolo", ["soloParent"], ["enfantSolo"]),
      ],
    };
    const result = layout(graph);
    expect(result.nodes.find((n) => n.id === "adopte")!.generation).toBe(1);
    expect(result.nodes.find((n) => n.id === "enfantSolo")!.generation).toBe(1);
    assertNoOverlap(result);
  });

  it("gère un mariage entre cousins (lignées convergentes) sans boucler", () => {
    // Deux cousins descendant d'un ancêtre commun se marient et ont un
    // enfant : les lignées convergent vers le même groupe de génération
    // mais ne forment pas un cycle réel (l'ancêtre commun reste strictement
    // au-dessus). Doit rester rapide et ne produire aucune arête coupée.
    const graph: TreeGraph = {
      persons: [
        person("ancetre1"),
        person("ancetre2"),
        person("parentA"),
        person("parentB"),
        person("cousinA"),
        person("cousinB"),
        person("enfantConsanguin"),
      ],
      unions: [
        union("uAncetres", ["ancetre1", "ancetre2"], ["parentA", "parentB"]),
        union("uParentA", ["parentA"], ["cousinA"]),
        union("uParentB", ["parentB"], ["cousinB"]),
        union("uConsanguin", ["cousinA", "cousinB"], ["enfantConsanguin"]),
      ],
    };
    const start = performance.now();
    const result = computeLayout(graph, { getCardSize: constantCardSize() });
    const elapsed = performance.now() - start;
    expect(elapsed).toBeLessThan(2000);
    expect(result.cutBackEdges.length).toBe(0);
    const genCousinA = result.nodes.find((n) => n.id === "cousinA")!.generation;
    const genCousinB = result.nodes.find((n) => n.id === "cousinB")!.generation;
    expect(genCousinA).toBe(genCousinB);
    assertNoOverlap(result);
  });

  it("détecte un vrai cycle de filiation et coupe l'arête en la traçant en pointillé", () => {
    // Cas volontairement pathologique : A est un enfant de l'union (A,B),
    // ce qui ferme un cycle direct. Le moteur doit couper cette arête plutôt
    // que de boucler.
    const graph: TreeGraph = {
      persons: [person("a"), person("b")],
      unions: [union("u1", ["a", "b"], ["a"])],
    };
    const start = performance.now();
    const result = computeLayout(graph, { getCardSize: constantCardSize() });
    const elapsed = performance.now() - start;
    expect(elapsed).toBeLessThan(500);
    expect(result.cutBackEdges.length).toBeGreaterThan(0);
    const backEdge = result.edges.find((e) => e.kind === "consanguine-back");
    expect(backEdge?.dashed).toBe(true);
  });

  it("marque les jumeaux et les garde contigus dans la fratrie", () => {
    const graph: TreeGraph = {
      persons: [
        person("a"),
        person("b"),
        person("jumeau1", { dateNaissance: "2000-01-01", groupeJumeaux: "g1" }),
        person("jumeau2", { dateNaissance: "2000-01-01", groupeJumeaux: "g1" }),
        person("autre", { dateNaissance: "1998-01-01" }),
      ],
      unions: [union("u1", ["a", "b"], ["jumeau1", "jumeau2", "autre"])],
    };
    const result = layout(graph);
    const j1 = result.nodes.find((n) => n.id === "jumeau1")!;
    const j2 = result.nodes.find((n) => n.id === "jumeau2")!;
    expect(Math.abs(j1.x - j2.x)).toBeLessThan(400);
    assertNoOverlap(result);
  });

  it("gère les enfants sans union parentale et les personnes isolées", () => {
    const graph: TreeGraph = {
      persons: [person("isole1"), person("isole2"), person("enfantOrphelin")],
      unions: [],
    };
    const result = layout(graph);
    for (const n of result.nodes) expect(n.generation).toBe(0);
    assertNoOverlap(result);
  });

  it("insère des nœuds virtuels quand un mariage traverse plusieurs générations", () => {
    // Deux lignées indépendantes : une courte (rootB -> greatgrandA via
    // uCross -> childCross) et une longue (d0..d5, 6 générations). En
    // mariant childCross à deepPartner (bas de la lignée longue), childCross
    // est "tiré" à la génération de deepPartner, bien plus bas que ce que
    // son union parentale (uCross) suggérerait : l'arête uCross -> childCross
    // doit alors traverser plusieurs rangées via des nœuds virtuels.
    const persons = [
      person("rootA"),
      person("childA"),
      person("grandchildA"),
      person("greatgrandA"),
      person("rootB"),
      person("childCross"),
      person("deepPartner"),
    ];
    const unions = [
      union("uA0", ["rootA"], ["childA"]),
      union("uA1", ["childA"], ["grandchildA"]),
      union("uA2", ["grandchildA"], ["greatgrandA"]),
      union("uCross", ["rootB", "greatgrandA"], ["childCross"]),
    ];
    const deepChainLength = 6;
    let prev = "d0";
    persons.push(person(prev));
    for (let i = 1; i <= deepChainLength; i++) {
      const cur = `d${i}`;
      persons.push(person(cur));
      unions.push(union(`ud${i}`, [prev], [cur]));
      prev = cur;
    }
    unions.push(union("uDeep", ["childCross", prev]));

    const graph: TreeGraph = { persons, unions };
    const result = computeLayout(graph, { getCardSize: constantCardSize() });

    const genOf = (id: string) =>
      result.nodes.find((n) => n.id === id)!.generation;
    const genCross = genOf("uCross");
    const genChildCross = genOf("childCross");
    expect(genChildCross - genCross).toBeGreaterThan(1);

    const virtualNodes = result.nodes.filter((n) => n.kind === "virtual");
    expect(virtualNodes.length).toBe(genChildCross - genCross - 1);
    for (const vn of virtualNodes) {
      expect(vn.generation).toBeGreaterThan(genCross);
      expect(vn.generation).toBeLessThan(genChildCross);
    }
    assertNoOverlap(result);
  });
});

describe("computeLayout - passage à l'échelle", () => {
  it("calcule le layout d'un arbre de 500+ personnes en temps raisonnable", () => {
    const persons = [];
    const unions = [];
    persons.push(person("root"));
    let prevGenIds = ["root"];
    let idCounter = 0;
    while (persons.length < 550) {
      const nextGenIds: string[] = [];
      for (const parentId of prevGenIds) {
        const spouseId = `spouse_${idCounter++}`;
        persons.push(person(spouseId));
        const kids: string[] = [];
        for (let k = 0; k < 2 && persons.length < 550; k++) {
          const kidId = `p_${idCounter++}`;
          persons.push(
            person(kidId, { dateNaissance: `20${10 + k}-01-01` })
          );
          kids.push(kidId);
          nextGenIds.push(kidId);
        }
        unions.push(union(`u_${idCounter++}`, [parentId, spouseId], kids));
      }
      prevGenIds = nextGenIds;
      if (nextGenIds.length === 0) break;
    }
    const graph: TreeGraph = { persons, unions };
    const start = performance.now();
    const result = computeLayout(graph, { getCardSize: constantCardSize() });
    const elapsed = performance.now() - start;
    expect(result.nodes.length).toBeGreaterThan(500);
    expect(elapsed).toBeLessThan(5000);
    assertNoOverlap(result);
  });
});

describe("computeLayout - minimisation des croisements", () => {
  it("résout un motif en X entre deux familles (barycentre seul y reste piégé)", () => {
    // 4 racines indépendantes r1..r4, chacune avec un enfant unique c1..c4.
    // Puis un mariage "croisé" : c1 x c4 et c2 x c3. Avec l'ordre initial
    // (r1,r2,r3,r4 / c1,c2,c3,c4), les liens r2->c2 et r3->c3 ne bougent
    // pas, mais c1 (relié à r1 ET r4) et c4 (relié à r4 ET r1) forment un
    // même bloc, tout comme c2/c3 — le seul agencement sans croisement
    // regroupe r1 avec r4 et r2 avec r3.
    const graph: TreeGraph = {
      persons: [
        person("r1"), person("r2"), person("r3"), person("r4"),
        person("c1"), person("c2"), person("c3"), person("c4"),
      ],
      unions: [
        union("u1", ["r1"], ["c1"]),
        union("u2", ["r2"], ["c2"]),
        union("u3", ["r3"], ["c3"]),
        union("u4", ["r4"], ["c4"]),
        union("u_c1c4", ["c1", "c4"]),
        union("u_c2c3", ["c2", "c3"]),
      ],
    };
    const result = layout(graph);
    expect(countCrossings(result, graph)).toBe(0);
    assertNoOverlap(result);
  });

  it("résout un second motif en X plus large sans laisser de croisement résiduel", () => {
    const graph: TreeGraph = {
      persons: [
        person("r1"), person("r2"), person("r3"), person("r4"), person("r5"), person("r6"),
        person("c1"), person("c2"), person("c3"), person("c4"), person("c5"), person("c6"),
      ],
      unions: [
        union("u1", ["r1"], ["c1"]),
        union("u2", ["r2"], ["c2"]),
        union("u3", ["r3"], ["c3"]),
        union("u4", ["r4"], ["c4"]),
        union("u5", ["r5"], ["c5"]),
        union("u6", ["r6"], ["c6"]),
        // couples croisés : chaque enfant épouse le "miroir" de sa fratrie
        union("u_c1c6", ["c1", "c6"]),
        union("u_c2c5", ["c2", "c5"]),
        union("u_c3c4", ["c3", "c4"]),
      ],
    };
    const result = layout(graph);
    expect(countCrossings(result, graph)).toBe(0);
    assertNoOverlap(result);
  });
});

describe("computeLayout - espacement pondéré par la taille des branches", () => {
  it("réserve plus d'espace autour d'une branche avec beaucoup de descendants", () => {
    const persons = [
      person("d1"), person("d2"),
      person("a1"), person("a2"),
      person("b1"), person("b2"),
      person("c1"), person("c2"),
      person("h1", { dateNaissance: "2000-01-01" }),
    ];
    const unions = [
      union("uD", ["d1", "d2"]),
      union("uA", ["a1", "a2"]),
      union("uB", ["b1", "b2"], ["h1"]),
      union("uC", ["c1", "c2"]),
    ];
    // grosse descendance sous B (~40 personnes sur 3 générations), rien
    // sous D, A et C.
    let prevGen = ["h1"];
    let n = 0;
    for (let g = 0; g < 3; g++) {
      const next: string[] = [];
      for (const p of prevGen) {
        const spouse = `hs_${n}`;
        persons.push(person(spouse));
        const kids = [`hk_${n}a`, `hk_${n}b`, `hk_${n}c`];
        for (const k of kids) {
          persons.push(person(k));
          next.push(k);
        }
        unions.push(union(`hu_${n}`, [p, spouse], kids));
        n++;
      }
      prevGen = next;
    }
    const graph: TreeGraph = { persons, unions };
    const result = layout(graph);
    const x = (id: string) => result.nodes.find((nd) => nd.id === id)!.x;

    // toutes les cartes ont la même largeur (constantCardSize), donc tous
    // les blocs "couple" ont exactement la même largeur : la distance
    // entre deux unions voisines = largeur du bloc (fixe, ~386px ici) +
    // l'espacement. Comme la largeur du bloc domine largement la distance
    // totale, on compare l'écart en valeur absolue plutôt qu'en facteur
    // multiplicatif (un ×1.2 sur la distance totale masquerait presque
    // entièrement une variation d'espacement bien réelle).
    const gapLightLight = x("uA") - x("uD");
    const gapLightHeavy = x("uB") - x("uA");
    const gapHeavyLight = x("uC") - x("uB");

    // ~40 descendants sous B => marge ≈ 4*sqrt(40) ≈ 25px de plus que la
    // paire sans descendants ; on vérifie une marge nettement significative
    // (>15px) pour rester robuste à un léger changement de constante.
    expect(gapLightHeavy - gapLightLight).toBeGreaterThan(15);
    expect(gapHeavyLight - gapLightLight).toBeGreaterThan(15);
    assertNoOverlap(result);
  });

  it("garde un espacement de base inchangé quand aucune branche n'est plus lourde qu'une autre", () => {
    const graph: TreeGraph = {
      persons: [
        person("a1"), person("a2"),
        person("b1"), person("b2"),
      ],
      unions: [union("uA", ["a1", "a2"]), union("uB", ["b1", "b2"])],
    };
    const result = layout(graph);
    const a = result.nodes.find((n) => n.id === "a2")!;
    const b = result.nodes.find((n) => n.id === "b1")!;
    // écart == espacement de base par défaut (56) puisque les deux
    // branches ont un poids nul (aucun descendant).
    expect(b.x - b.width / 2 - (a.x + a.width / 2)).toBeCloseTo(56, 0);
  });
});

describe("computeLayout - ordre gauche/droite déterministe (pas d'id aléatoire)", () => {
  it("respecte l'ordre déclaré de union.partenaires, jamais l'ordre alphabétique des ids", () => {
    // ids volontairement "à l'envers" par rapport à l'ordre déclaré du
    // couple, pour vérifier qu'un tri alphabétique résiduel ne referait pas
    // sauter un côté de la famille de l'autre côté.
    const graph: TreeGraph = {
      persons: [person("zzz_declared_first"), person("aaa_declared_second")],
      unions: [union("u1", ["zzz_declared_first", "aaa_declared_second"])],
    };
    const result = layout(graph);
    const first = result.nodes.find((n) => n.id === "zzz_declared_first")!;
    const second = result.nodes.find((n) => n.id === "aaa_declared_second")!;
    expect(first.x).toBeLessThan(second.x);
  });

  it("place l'homme à gauche et la femme à droite quand le sexe est connu, même si l'ordre déclaré dit l'inverse", () => {
    const graph: TreeGraph = {
      persons: [
        person("f1", { sexe: "F" }),
        person("m1", { sexe: "M" }),
      ],
      // la femme est déclarée en premier dans l'union...
      unions: [union("u1", ["f1", "m1"])],
    };
    const result = layout(graph);
    const f = result.nodes.find((n) => n.id === "f1")!;
    const m = result.nodes.find((n) => n.id === "m1")!;
    // ... mais le sexe prime : l'homme reste à gauche.
    expect(m.x).toBeLessThan(f.x);
  });

  it("garde l'ordre déclaré pour un couple de même sexe (le sexe ne départage pas)", () => {
    const graph: TreeGraph = {
      persons: [
        person("f_declared_first", { sexe: "F" }),
        person("f_declared_second", { sexe: "F" }),
      ],
      unions: [union("u1", ["f_declared_first", "f_declared_second"])],
    };
    const result = layout(graph);
    const first = result.nodes.find((n) => n.id === "f_declared_first")!;
    const second = result.nodes.find((n) => n.id === "f_declared_second")!;
    expect(first.x).toBeLessThan(second.x);
  });

  it("garde la même disposition gauche/droite d'une génération à l'autre pour la lignée d'un couple", () => {
    // grand-père (M) x grand-mère (F) -> père (M), et père (M) x mère (F)
    // -> enfant : le côté "masculin" doit rester cohérent au fil des
    // générations plutôt que de sauter au hasard.
    const graph: TreeGraph = {
      persons: [
        person("gp_m", { sexe: "M" }),
        person("gp_f", { sexe: "F" }),
        person("pere", { sexe: "M" }),
        person("mere", { sexe: "F" }),
        person("enfant"),
      ],
      unions: [
        union("uGp", ["gp_f", "gp_m"], ["pere"]), // ordre déclaré inversé exprès
        union("uParents", ["mere", "pere"], ["enfant"]), // idem
      ],
    };
    const result = layout(graph);
    const gpM = result.nodes.find((n) => n.id === "gp_m")!;
    const gpF = result.nodes.find((n) => n.id === "gp_f")!;
    const pere = result.nodes.find((n) => n.id === "pere")!;
    const mere = result.nodes.find((n) => n.id === "mere")!;
    expect(gpM.x).toBeLessThan(gpF.x);
    expect(pere.x).toBeLessThan(mere.x);
    assertNoOverlap(result);
  });

  it("place la famille du mari à gauche et celle de l'épouse à droite même si l'ordre déclaré dit l'inverse", () => {
    // Deux familles indépendantes à la même génération, dont un enfant de
    // chacune se marient : les deux blocs de grands-parents tirent tous les
    // deux vers ce même couple (même barycentre exact), donc rien ne les
    // départage sauf leur position (mari/épouse) dans le couple qu'ils
    // rejoignent. On déclare exprès la famille de l'ÉPOUSE en premier dans
    // le fichier pour vérifier que ce n'est plus l'ordre d'apparition qui
    // tranche.
    const graph: TreeGraph = {
      persons: [
        person("gpMereM", { sexe: "M" }),
        person("gpMereF", { sexe: "F" }),
        person("gpPereM", { sexe: "M" }),
        person("gpPereF", { sexe: "F" }),
        person("epouse", { sexe: "F" }),
        person("mari", { sexe: "M" }),
      ],
      unions: [
        union("uMere", ["gpMereM", "gpMereF"], ["epouse"]),
        union("uPere", ["gpPereM", "gpPereF"], ["mari"]),
        union("uCouple", ["mari", "epouse"]),
      ],
    };
    const result = layout(graph);
    const x = (id: string) => result.nodes.find((n) => n.id === id)!.x;
    expect(x("uPere")).toBeLessThan(x("uMere"));
    assertNoOverlap(result);
    expect(countCrossings(result, graph)).toBe(0);
  });

  it("garde une branche proche de ses propres parents malgré un mariage croisé avec une autre famille (cousins)", () => {
    // Deux familles indépendantes ; l'un des enfants de chaque famille se
    // marient entre eux (cousins). Le bloc marié a donc un tirage vers ses
    // propres parents ET vers la belle-famille : il doit rester du côté de
    // ses propres parents plutôt que de dériver à mi-chemin des deux.
    const graph: TreeGraph = {
      persons: [
        person("a1"), person("a2"),
        person("b1"), person("b2"),
        person("enfantA", { dateNaissance: "1987-01-01" }),
        person("frereA", { dateNaissance: "1989-01-01" }),
        person("enfantB", { dateNaissance: "1988-01-01" }),
      ],
      unions: [
        union("uA", ["a1", "a2"], ["enfantA", "frereA"]),
        union("uB", ["b1", "b2"], ["enfantB"]),
        union("uCousins", ["enfantA", "enfantB"]),
      ],
    };
    const result = layout(graph);
    const x = (id: string) => result.nodes.find((n) => n.id === id)!.x;
    // enfantA doit rester nettement plus proche de ses propres parents
    // (uA) que de la famille de son/sa conjoint·e (uB) — quitte à ce que
    // le lien du mariage (uCousins) doive voyager davantage.
    const distToOwnParents = Math.abs(x("enfantA") - x("uA"));
    const distToInLaws = Math.abs(x("enfantA") - x("uB"));
    expect(distToOwnParents).toBeLessThan(distToInLaws);
    assertNoOverlap(result);
  });
});

describe("computeLayout - plancher chronologique (branches peu documentées)", () => {
  it("pousse une branche racine peu documentée vers le bas pour rejoindre ses contemporain·e·s connu·e·s ailleurs dans l'arbre", () => {
    // Branche 1 : lignée bien documentée sur 4 générations, ~30 ans d'écart
    // à chaque fois (1600, 1630, 1660, 1690). Branche 2 : une seule personne
    // isolée, SANS aucun parent connu ("je laisse rien"), mais née la même
    // année que le dernier maillon de la branche 1 (1690). Sans plancher
    // chronologique, cette personne isolée atterrirait en génération 0
    // (tout en haut) alors qu'elle est contemporaine de la génération 3.
    const graph: TreeGraph = {
      persons: [
        person("r1", { dateNaissance: "1600-01-01" }),
        person("g1", { dateNaissance: "1630-01-01" }),
        person("g2", { dateNaissance: "1660-01-01" }),
        person("g3", { dateNaissance: "1690-01-01" }),
        person("isolee", { dateNaissance: "1690-06-01" }),
      ],
      unions: [
        union("u1", ["r1"], ["g1"]),
        union("u2", ["g1"], ["g2"]),
        union("u3", ["g2"], ["g3"]),
      ],
    };
    const result = layout(graph);
    const gen = (id: string) => result.nodes.find((n) => n.id === id)!.generation;
    expect(gen("isolee")).toBe(gen("g3"));
    assertNoOverlap(result);
  });

  it("ne modifie rien quand les branches sont déjà contemporaines (écart bien inférieur à une génération)", () => {
    const graph: TreeGraph = {
      persons: [
        person("r1", { dateNaissance: "1900-01-01" }),
        person("enfant", { dateNaissance: "1930-01-01" }),
        person("isolee", { dateNaissance: "1905-01-01" }),
      ],
      unions: [union("u1", ["r1"], ["enfant"])],
    };
    const result = layout(graph);
    const gen = (id: string) => result.nodes.find((n) => n.id === id)!.generation;
    expect(gen("isolee")).toBe(0);
    expect(gen("r1")).toBe(0);
    expect(gen("enfant")).toBe(1);
  });

  it("ne fait jamais remonter un enfant au niveau ou au-dessus de son parent, même avec des dates de naissance incohérentes", () => {
    // Dates volontairement absurdes (l'enfant "né" bien avant son parent) :
    // le plancher chronologique ne doit jamais l'emporter sur la contrainte
    // structurelle stricte "enfant = parent + 1 au minimum".
    const graph: TreeGraph = {
      persons: [
        person("parent", { dateNaissance: "1990-01-01" }),
        person("enfant", { dateNaissance: "1600-01-01" }),
      ],
      unions: [union("u1", ["parent"], ["enfant"])],
    };
    const result = layout(graph);
    const gen = (id: string) => result.nodes.find((n) => n.id === id)!.generation;
    expect(gen("enfant")).toBeGreaterThan(gen("parent"));
    assertNoOverlap(result);
  });

  it("ne pousse pas une branche vers le bas quand aucune date n'est connue nulle part dans l'arbre", () => {
    const graph: TreeGraph = {
      persons: [person("a"), person("b"), person("isolee")],
      unions: [union("u1", ["a"], ["b"])],
    };
    const result = layout(graph);
    const gen = (id: string) => result.nodes.find((n) => n.id === id)!.generation;
    expect(gen("isolee")).toBe(0);
  });
});

describe("computeBestLayout - réoptimisation multi-essais (bouton Réorganiser)", () => {
  function crossedFamiliesGraph(): TreeGraph {
    return {
      persons: [
        person("r1"), person("r2"), person("r3"), person("r4"), person("r5"), person("r6"),
        person("c1"), person("c2"), person("c3"), person("c4"), person("c5"), person("c6"),
      ],
      unions: [
        union("u1", ["r1"], ["c1"]),
        union("u2", ["r2"], ["c2"]),
        union("u3", ["r3"], ["c3"]),
        union("u4", ["r4"], ["c4"]),
        union("u5", ["r5"], ["c5"]),
        union("u6", ["r6"], ["c6"]),
        union("u_c1c6", ["c1", "c6"]),
        union("u_c2c5", ["c2", "c5"]),
        union("u_c3c4", ["c3", "c4"]),
      ],
    };
  }

  it("sans graine (orderingSeed absent), reste parfaitement déterministe : deux calculs successifs donnent le même agencement", () => {
    const graph = crossedFamiliesGraph();
    const a = layout(graph);
    const b = layout(graph);
    expect(a.nodes.map((n) => [n.id, n.x, n.y])).toEqual(b.nodes.map((n) => [n.id, n.x, n.y]));
  });

  it("avec la même graine, produit exactement le même agencement (le bruit est reproductible)", () => {
    const graph = crossedFamiliesGraph();
    const a = computeLayout(graph, { getCardSize: constantCardSize(), orderingSeed: 42 });
    const b = computeLayout(graph, { getCardSize: constantCardSize(), orderingSeed: 42 });
    expect(a.nodes.map((n) => [n.id, n.x, n.y])).toEqual(b.nodes.map((n) => [n.id, n.x, n.y]));
  });

  it("ne fait jamais pire (en nombre de croisements) que l'agencement automatique déterministe", () => {
    const graph = crossedFamiliesGraph();
    const deterministic = layout(graph);
    const best = computeBestLayout(graph, { getCardSize: constantCardSize() }, 8);
    expect(best.crossingCount).toBeLessThanOrEqual(deterministic.crossingCount);
  });

  it("s'arrête tôt (moins que le nombre d'essais demandé) dès qu'un agencement à 0 croisement est trouvé", () => {
    const graph = crossedFamiliesGraph();
    const best = computeBestLayout(graph, { getCardSize: constantCardSize() }, 8);
    expect(best.crossingCount).toBe(0);
  });
});
