import type { Person, Sexe, Union } from "../types/model";

/** Vue minimale du document dont a besoin le calcul de parenté — un
 * `Pick<TreeDoc, ...>` local pour ne pas dépendre du store depuis un
 * utilitaire pur. */
export interface KinshipDoc {
  persons: Record<string, Person>;
  unions: Record<string, Union>;
}

export interface KinshipPath {
  /** ids de personnes le long du chemin, dans l'ordre A -> ... -> B (inclut
   * A et B). Le plus court possible : par lien de sang, il passe forcément
   * par l'ancêtre commun le plus proche — c'est en général le seul chemin
   * de filiation qui existe entre deux personnes dans l'arbre. */
  personIds: string[];
  /** ids d'union entre chaque paire de personnes consécutives de
   * `personIds` (longueur = personIds.length - 1). */
  unionIds: string[];
}

export interface KinshipResult {
  /** Libellé principal, ex. "Cousin germain", "Grand-mère", "Conjoint·e". */
  label: string;
  /** Note complémentaire (ancêtre commun), le cas échéant. */
  detail?: string;
  /** Chemin reliant les deux personnes, pour affichage sur l'arbre. */
  path?: KinshipPath;
}

const MAX_DEPTH = 15;

interface AncestorEntry {
  distance: number;
  /** Pour reconstruire le chemin vers la personne de départ : le nœud plus
   * proche d'elle, et l'union empruntée pour l'atteindre depuis cet
   * ancêtre. Absents à la racine du parcours (= la personne de départ). */
  viaChildId?: string;
  viaUnionId?: string;
}

/** Remonte la lignée de sang d'une personne (via `unionParentale`, jamais
 * plus d'un couple de parents par personne dans ce modèle) et renvoie, pour
 * chaque ancêtre atteint, la distance en générations la plus courte pour y
 * parvenir ainsi que de quoi reconstruire le chemin. Un mariage consanguin
 * peut faire atteindre le même ancêtre par deux chemins : on garde alors le
 * plus court. Protégé contre les cycles. */
function ancestorsWithPath(doc: KinshipDoc, personId: string): Map<string, AncestorEntry> {
  const result = new Map<string, AncestorEntry>();
  function visit(pid: string, d: number, path: Set<string>, viaChildId?: string, viaUnionId?: string) {
    if (d > MAX_DEPTH || path.has(pid)) return;
    const existing = result.get(pid);
    if (existing !== undefined && existing.distance <= d) return;
    result.set(pid, { distance: d, viaChildId, viaUnionId });
    const person = doc.persons[pid];
    const unionId = person?.unionParentale;
    if (!unionId) return;
    const union = doc.unions[unionId];
    if (!union) return;
    const nextPath = new Set(path);
    nextPath.add(pid);
    for (const parentId of union.partenaires) {
      if (doc.persons[parentId]) visit(parentId, d + 1, nextPath, pid, unionId);
    }
  }
  visit(personId, 0, new Set());
  return result;
}

/** Reconstruit le chemin ancêtre -> personne de départ (dans cet ordre) à
 * partir de la table renvoyée par `ancestorsWithPath`. */
function reconstructDownward(
  ancestors: Map<string, AncestorEntry>,
  fromAncestorId: string
): { personIds: string[]; unionIds: string[] } {
  const personIds: string[] = [];
  const unionIds: string[] = [];
  let cur: string | undefined = fromAncestorId;
  while (cur !== undefined) {
    personIds.push(cur);
    const entry: AncestorEntry = ancestors.get(cur)!;
    if (entry.viaUnionId) unionIds.push(entry.viaUnionId);
    cur = entry.viaChildId;
  }
  return { personIds, unionIds };
}

function ordinal(n: number): string {
  return `${n}ᵉ`;
}

function greatPrefix(n: number): string {
  return "arrière-".repeat(Math.max(0, n));
}

function gendered(sexe: Sexe | undefined, m: string, f: string): string {
  if (sexe === "M") return m;
  if (sexe === "F") return f;
  return `${m}/${f}`;
}

function capitalize(s: string): string {
  return s.length === 0 ? s : s.charAt(0).toUpperCase() + s.slice(1);
}

/** B descend de A, séparés de `n` générations (1 = enfant, 2 = petit-enfant,
 * 3 = arrière-petit-enfant…). Termes neutres — le français ne distingue pas
 * "enfant"/"petit-enfant" par sexe dans l'usage courant. */
function descendantTerm(n: number): string {
  if (n === 1) return "enfant";
  return `${greatPrefix(n - 2)}petit-enfant`;
}
function ascendantTerm(n: number, sexe?: Sexe): string {
  if (n === 1) return gendered(sexe, "père", "mère");
  return `${greatPrefix(n - 2)}${gendered(sexe, "grand-père", "grand-mère")}`;
}
function uncleTerm(diff: number, sexe?: Sexe): string {
  if (diff === 1) return gendered(sexe, "oncle", "tante");
  return `${greatPrefix(diff - 2)}${gendered(sexe, "grand-oncle", "grand-tante")}`;
}
function nephewTerm(diff: number, sexe?: Sexe): string {
  if (diff === 1) return gendered(sexe, "neveu", "nièce");
  return `${greatPrefix(diff - 2)}${gendered(sexe, "petit-neveu", "petite-nièce")}`;
}
function cousinTerm(degree: number, removal: number, sexe?: Sexe): string {
  let base: string;
  if (degree === 1) base = gendered(sexe, "cousin germain", "cousine germaine");
  else if (degree === 2) base = gendered(sexe, "cousin issu de germain", "cousine issue de germaine");
  else base = gendered(sexe, `cousin au ${ordinal(degree)} degré`, `cousine au ${ordinal(degree)} degré`);
  if (removal > 0) base += `, à ${removal} génération${removal > 1 ? "s" : ""} d'écart`;
  return base;
}

/** Libellé du lien de sang de B vu depuis A, sachant que leur ancêtre commun
 * le plus proche est à `dA` générations de A et `dB` générations de B. Ne
 * gère pas le cas germain/demi-germain (dA=dB=1), tranché par l'appelant qui
 * a accès aux unions parentales exactes. */
function classifyBlood(dA: number, dB: number, sexeB?: Sexe): string {
  if (dA === 0) return capitalize(descendantTerm(dB));
  if (dB === 0) return capitalize(ascendantTerm(dA, sexeB));
  const lo = Math.min(dA, dB);
  if (lo === 1) {
    return capitalize(dA === 1 ? nephewTerm(dB - 1, sexeB) : uncleTerm(dA - 1, sexeB));
  }
  const degree = lo - 1;
  const removal = Math.abs(dA - dB);
  return capitalize(cousinTerm(degree, removal, sexeB));
}

/** Trouve et nomme (en français) le lien de parenté entre deux personnes du
 * même arbre : lien de sang par ancêtre commun le plus proche (ligne
 * directe, fratrie germaine/demi, oncle/tante, cousins avec degré et
 * éloignement), plus le lien conjugal direct s'il existe. Renvoie `null` si
 * `idA === idB`. */
export function computeRelationship(
  doc: KinshipDoc,
  idA: string,
  idB: string
): KinshipResult | null {
  if (idA === idB) return null;
  const personA = doc.persons[idA];
  const personB = doc.persons[idB];
  if (!personA || !personB) return null;

  let spouseNote: string | undefined;
  let spouseUnionId: string | undefined;
  for (const uid of personA.unions) {
    const u = doc.unions[uid];
    if (u && u.partenaires.includes(idB)) {
      spouseNote = !u.dateFin && u.type !== "divorce" ? "Conjoint·e" : "Ex-conjoint·e";
      spouseUnionId = uid;
      break;
    }
  }

  const ancA = ancestorsWithPath(doc, idA);
  const ancB = ancestorsWithPath(doc, idB);
  let best: { id: string; dA: number; dB: number } | null = null;
  for (const [id, a] of ancA) {
    const b = ancB.get(id);
    if (b === undefined) continue;
    if (!best || a.distance + b.distance < best.dA + best.dB) {
      best = { id, dA: a.distance, dB: b.distance };
    }
  }

  if (!best) {
    if (spouseNote) {
      return {
        label: spouseNote,
        path: spouseUnionId ? { personIds: [idA, idB], unionIds: [spouseUnionId] } : undefined,
      };
    }
    return {
      label: "Aucun lien de parenté trouvé",
      detail: "Dans la partie de l'arbre renseignée (recherche limitée à 15 générations)",
    };
  }

  const label =
    best.dA === 1 && best.dB === 1
      ? capitalize(
          personA.unionParentale && personA.unionParentale === personB.unionParentale
            ? gendered(personB.sexe, "frère", "sœur")
            : gendered(personB.sexe, "demi-frère", "demi-sœur")
        )
      : classifyBlood(best.dA, best.dB, personB.sexe);

  const ancestorPerson = doc.persons[best.id];
  const detail =
    best.dA > 0 && best.dB > 0 && ancestorPerson
      ? `Ancêtre commun : ${ancestorPerson.prénom} ${ancestorPerson.nom}`.trim()
      : undefined;

  const downA = reconstructDownward(ancA, best.id);
  const downB = reconstructDownward(ancB, best.id);
  const upAPersons = [...downA.personIds].reverse();
  const upAUnions = [...downA.unionIds].reverse();
  const path: KinshipPath = {
    personIds: [...upAPersons, ...downB.personIds.slice(1)],
    unionIds: [...upAUnions, ...downB.unionIds],
  };

  if (spouseNote) {
    return { label: `${spouseNote} — également ${label.toLowerCase()}`, detail, path };
  }
  return { label, detail, path };
}
