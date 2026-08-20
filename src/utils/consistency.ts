import type { TreeDoc } from "../store/treeStore";
import type { Person, Union } from "../types/model";
import { parseYear } from "./dates";

export interface ConsistencyIssue {
  id: string;
  severity: "error" | "warning";
  category: string;
  message: string;
  personIds: string[];
  unionIds: string[];
}

function fullName(p: Person): string {
  return `${p.prénom} ${p.nom}`.trim() || "(sans nom)";
}

/** Détecte les incohérences de dates/liens les plus courantes dans l'arbre —
 * jamais bloquant, purement informatif : la saisie généalogique reste
 * volontairement permissive (sources contradictoires, actes approximatifs),
 * mais un signalement aide à repérer une faute de frappe (année inversée,
 * décennie oubliée…). Ne compare que les précisions "année" disponibles via
 * `parseYear`, donc reste robuste aux dates partielles. */
export function checkConsistency(doc: Pick<TreeDoc, "persons" | "unions">): ConsistencyIssue[] {
  const issues: ConsistencyIssue[] = [];
  const persons = Object.values(doc.persons);
  const unions = Object.values(doc.unions);

  for (const p of persons) {
    const birth = parseYear(p.dateNaissance);
    const death = parseYear(p.dateDécès);

    if (birth !== null && death !== null && death < birth) {
      issues.push({
        id: `deces-avant-naissance:${p.id}`,
        severity: "error",
        category: "Dates",
        message: `${fullName(p)} : décès (${death}) antérieur à la naissance (${birth}).`,
        personIds: [p.id],
        unionIds: [],
      });
    }

    if (birth !== null && death !== null && death - birth > 115) {
      issues.push({
        id: `longevite-excessive:${p.id}`,
        severity: "warning",
        category: "Dates",
        message: `${fullName(p)} : ${death - birth} ans à son décès — à vérifier.`,
        personIds: [p.id],
        unionIds: [],
      });
    }

    if (p.vivant && p.dateDécès) {
      issues.push({
        id: `vivant-avec-deces:${p.id}`,
        severity: "warning",
        category: "Statut",
        message: `${fullName(p)} : marqué·e vivant·e mais une date de décès est renseignée.`,
        personIds: [p.id],
        unionIds: [],
      });
    }
  }

  for (const u of unions) {
    const début = parseYear(u.dateDébut);
    const fin = parseYear(u.dateFin);
    if (début !== null && fin !== null && fin < début) {
      issues.push({
        id: `union-fin-avant-debut:${u.id}`,
        severity: "warning",
        category: "Unions",
        message: `Une union se termine (${fin}) avant d'avoir commencé (${début}).`,
        personIds: [],
        unionIds: [u.id],
      });
    }

    for (const partnerId of u.partenaires) {
      const partner = doc.persons[partnerId];
      if (!partner) continue;
      const partnerBirth = parseYear(partner.dateNaissance);
      if (début !== null && partnerBirth !== null && début < partnerBirth) {
        issues.push({
          id: `union-avant-naissance:${u.id}:${partnerId}`,
          severity: "error",
          category: "Unions",
          message: `${fullName(partner)} : union commencée (${début}) avant sa propre naissance (${partnerBirth}).`,
          personIds: [partnerId],
          unionIds: [u.id],
        });
      } else if (début !== null && partnerBirth !== null && début - partnerBirth < 10) {
        issues.push({
          id: `union-tres-jeune:${u.id}:${partnerId}`,
          severity: "warning",
          category: "Unions",
          message: `${fullName(partner)} : ${début - partnerBirth} ans au début de cette union — à vérifier.`,
          personIds: [partnerId],
          unionIds: [u.id],
        });
      }
    }

    checkParentChild(doc, u, issues);
  }

  checkTwins(persons, issues);

  return issues;
}

function checkParentChild(
  doc: Pick<TreeDoc, "persons" | "unions">,
  u: Union,
  issues: ConsistencyIssue[]
) {
  for (const enfant of u.enfants) {
    const child = doc.persons[enfant.personId];
    if (!child) continue;
    const childBirth = parseYear(child.dateNaissance);
    if (childBirth === null) continue;

    for (const parentId of u.partenaires) {
      const parent = doc.persons[parentId];
      if (!parent) continue;
      const parentBirth = parseYear(parent.dateNaissance);
      if (parentBirth !== null && childBirth < parentBirth) {
        issues.push({
          id: `enfant-avant-parent:${u.id}:${child.id}:${parentId}`,
          severity: "error",
          category: "Filiation",
          message: `${fullName(child)} (${childBirth}) né·e avant ${fullName(parent)} (${parentBirth}).`,
          personIds: [child.id, parentId],
          unionIds: [u.id],
        });
      } else if (parentBirth !== null && childBirth - parentBirth < 12) {
        issues.push({
          id: `parent-tres-jeune:${u.id}:${child.id}:${parentId}`,
          severity: "warning",
          category: "Filiation",
          message: `${fullName(parent)} : ${childBirth - parentBirth} ans à la naissance de ${fullName(child)} — à vérifier.`,
          personIds: [child.id, parentId],
          unionIds: [u.id],
        });
      }

      const parentDeath = parseYear(parent.dateDécès);
      if (parentDeath !== null && childBirth > parentDeath + 1) {
        issues.push({
          id: `enfant-apres-deces-parent:${u.id}:${child.id}:${parentId}`,
          severity: "warning",
          category: "Filiation",
          message: `${fullName(child)} (${childBirth}) né·e plus d'un an après le décès de ${fullName(parent)} (${parentDeath}).`,
          personIds: [child.id, parentId],
          unionIds: [u.id],
        });
      }
    }
  }
}

function checkTwins(persons: Person[], issues: ConsistencyIssue[]) {
  const groups = new Map<string, Person[]>();
  for (const p of persons) {
    if (!p.groupeJumeaux) continue;
    if (!groups.has(p.groupeJumeaux)) groups.set(p.groupeJumeaux, []);
    groups.get(p.groupeJumeaux)!.push(p);
  }
  for (const group of groups.values()) {
    const years = group.map((p) => parseYear(p.dateNaissance)).filter((y): y is number => y !== null);
    if (years.length < 2) continue;
    if (Math.max(...years) !== Math.min(...years)) {
      issues.push({
        id: `jumeaux-annees-differentes:${group.map((p) => p.id).sort().join(",")}`,
        severity: "warning",
        category: "Jumeaux",
        message: `Un groupe de jumeaux (${group.map(fullName).join(", ")}) a des années de naissance différentes.`,
        personIds: group.map((p) => p.id),
        unionIds: [],
      });
    }
  }
}
