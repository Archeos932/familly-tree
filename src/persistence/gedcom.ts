import type { GeneFile, Person, Sexe, TypeUnion, Union } from "../types/model";
import { createEmptyGeneFile, GENE_FORMAT_VERSION } from "../types/model";
import { newId } from "../utils/id";

/**
 * Export / import GEDCOM 5.5.1 — sous-ensemble couvrant : individus (nom,
 * sexe, naissance, décès), familles (conjoints, enfants, mariage, divorce).
 * Les champs personnalisés, photos et notes libres ne sont pas mappés dans
 * le standard GEDCOM et sont donc perdus à l'export (voir README).
 */

function gedcomDate(iso?: string): string | undefined {
  if (!iso) return undefined;
  const m = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(iso);
  if (!m) return iso;
  const months = [
    "JAN", "FEB", "MAR", "APR", "MAY", "JUN",
    "JUL", "AUG", "SEP", "OCT", "NOV", "DEC",
  ];
  const [, y, mo, d] = m;
  let out = y;
  if (mo) out = `${months[parseInt(mo, 10) - 1]} ${out}`;
  if (mo && d) out = `${parseInt(d, 10)} ${out}`;
  return out;
}

function isoFromGedcomDate(g: string): string | undefined {
  const months: Record<string, string> = {
    JAN: "01", FEB: "02", MAR: "03", APR: "04", MAY: "05", JUN: "06",
    JUL: "07", AUG: "08", SEP: "09", OCT: "10", NOV: "11", DEC: "12",
  };
  const parts = g.trim().split(/\s+/);
  if (parts.length === 1 && /^\d{4}$/.test(parts[0])) return parts[0];
  if (parts.length === 2) {
    const [mon, year] = parts;
    if (months[mon.toUpperCase()]) return `${year}-${months[mon.toUpperCase()]}`;
  }
  if (parts.length === 3) {
    const [day, mon, year] = parts;
    if (months[mon.toUpperCase()]) {
      return `${year}-${months[mon.toUpperCase()]}-${day.padStart(2, "0")}`;
    }
  }
  return g;
}

export function exportGedcom(gene: GeneFile): string {
  const lines: string[] = [];
  lines.push("0 HEAD");
  lines.push("1 SOUR ArbreGenealogique");
  lines.push("1 GEDC");
  lines.push("2 VERS 5.5.1");
  lines.push("2 FORM LINEAGE-LINKED");
  lines.push("1 CHAR UTF-8");

  const indiTag = new Map<string, string>();
  gene.persons.forEach((p, i) => indiTag.set(p.id, `@I${i + 1}@`));
  const famTag = new Map<string, string>();
  gene.unions.forEach((u, i) => famTag.set(u.id, `@F${i + 1}@`));

  for (const p of gene.persons) {
    const tag = indiTag.get(p.id)!;
    lines.push(`0 ${tag} INDI`);
    const surname = p.nom || "";
    lines.push(`1 NAME ${p.prénom || ""} /${surname}/`);
    if (p.nomDeNaissance && p.nomDeNaissance !== p.nom) {
      lines.push(`2 _MARNM ${p.nomDeNaissance}`);
    }
    const sexMap: Record<Sexe, string> = { M: "M", F: "F", X: "U", inconnu: "U" };
    lines.push(`1 SEX ${sexMap[p.sexe]}`);
    if (p.dateNaissance || p.lieuNaissance) {
      lines.push("1 BIRT");
      if (p.dateNaissance) lines.push(`2 DATE ${gedcomDate(p.dateNaissance)}`);
      if (p.lieuNaissance) lines.push(`2 PLAC ${p.lieuNaissance}`);
    }
    if (!p.vivant || p.dateDécès || p.lieuDécès) {
      lines.push("1 DEAT");
      if (p.dateDécès) lines.push(`2 DATE ${gedcomDate(p.dateDécès)}`);
      if (p.lieuDécès) lines.push(`2 PLAC ${p.lieuDécès}`);
    }
    if (p.profession) lines.push(`1 OCCU ${p.profession}`);
    if (p.notes) lines.push(`1 NOTE ${p.notes.replace(/\n/g, " ")}`);
    for (const uid of p.unions) {
      const ft = famTag.get(uid);
      if (ft) lines.push(`1 FAMS ${ft}`);
    }
    if (p.unionParentale) {
      const ft = famTag.get(p.unionParentale);
      if (ft) lines.push(`1 FAMC ${ft}`);
    }
  }

  for (const u of gene.unions) {
    const tag = famTag.get(u.id)!;
    lines.push(`0 ${tag} FAM`);
    if (u.partenaires[0]) lines.push(`1 HUSB ${indiTag.get(u.partenaires[0])}`);
    if (u.partenaires[1]) lines.push(`1 WIFE ${indiTag.get(u.partenaires[1])}`);
    for (const e of u.enfants) {
      const it = indiTag.get(e.personId);
      if (it) lines.push(`1 CHIL ${it}`);
    }
    if (u.type === "mariage" || u.type === "union libre") {
      lines.push("1 MARR");
      if (u.dateDébut) lines.push(`2 DATE ${gedcomDate(u.dateDébut)}`);
      if (u.lieu) lines.push(`2 PLAC ${u.lieu}`);
    }
    if (u.type === "divorce") {
      lines.push("1 DIV");
      if (u.dateFin) lines.push(`2 DATE ${gedcomDate(u.dateFin)}`);
    }
  }

  lines.push("0 TRLR");
  return lines.join("\n");
}

interface GedcomNode {
  level: number;
  tag: string;
  xref?: string;
  value?: string;
  children: GedcomNode[];
}

function parseGedcomLines(text: string): GedcomNode[] {
  const rawLines = text.split(/\r\n|\r|\n/).filter((l) => l.trim().length > 0);
  const roots: GedcomNode[] = [];
  const stack: GedcomNode[] = [];

  for (const raw of rawLines) {
    const m = /^(\d+)\s+(@[^@]+@\s+)?(\S+)(?:\s(.*))?$/.exec(raw.trim());
    if (!m) continue;
    const level = parseInt(m[1], 10);
    const xrefRaw = m[2]?.trim();
    const tag = m[3];
    const value = m[4];
    // format standard : LEVEL [XREF] TAG [VALUE] -- le xref n'apparaît en
    // 2e position que pour les records (0 @I1@ INDI) ; pour les pointeurs
    // internes (1 HUSB @I1@) le xref est dans la valeur, pas ici.
    const xref = level === 0 && xrefRaw ? xrefRaw : undefined;
    const node: GedcomNode = { level, tag, xref, value, children: [] };
    while (stack.length > 0 && stack[stack.length - 1].level >= level) stack.pop();
    if (stack.length === 0) roots.push(node);
    else stack[stack.length - 1].children.push(node);
    stack.push(node);
  }
  return roots;
}

function findChild(node: GedcomNode, tag: string): GedcomNode | undefined {
  return node.children.find((c) => c.tag === tag);
}
function findChildren(node: GedcomNode, tag: string): GedcomNode[] {
  return node.children.filter((c) => c.tag === tag);
}

export function importGedcom(text: string): GeneFile {
  const nodes = parseGedcomLines(text);
  const gene = createEmptyGeneFile("Arbre importé (GEDCOM)");

  const indiIdMap = new Map<string, string>(); // xref -> person.id
  const famIdMap = new Map<string, string>(); // xref -> union.id

  const indiNodes = nodes.filter((n) => n.tag === "INDI");
  const famNodes = nodes.filter((n) => n.tag === "FAM");

  for (const n of indiNodes) {
    const id = newId("person");
    indiIdMap.set(n.xref!, id);
    const nameNode = findChild(n, "NAME");
    let prénom = "";
    let nom = "";
    if (nameNode?.value) {
      const m = /^(.*?)\/(.*)\/\s*$/.exec(nameNode.value);
      if (m) {
        prénom = m[1].trim();
        nom = m[2].trim();
      } else {
        prénom = nameNode.value.trim();
      }
    }
    const sexNode = findChild(n, "SEX");
    const sexe: Sexe =
      sexNode?.value === "M" ? "M" : sexNode?.value === "F" ? "F" : "inconnu";
    const birt = findChild(n, "BIRT");
    const deat = findChild(n, "DEAT");
    const occu = findChild(n, "OCCU");
    const note = findChild(n, "NOTE");

    const person: Person = {
      id,
      prénom,
      nom,
      sexe,
      dateNaissance: birt ? isoFromGedcomDate(findChild(birt, "DATE")?.value ?? "") : undefined,
      lieuNaissance: birt ? findChild(birt, "PLAC")?.value : undefined,
      dateDécès: deat ? isoFromGedcomDate(findChild(deat, "DATE")?.value ?? "") : undefined,
      lieuDécès: deat ? findChild(deat, "PLAC")?.value : undefined,
      vivant: !deat,
      profession: occu?.value,
      notes: note?.value,
      champsPersonnalisés: [],
      unions: [],
    };
    gene.persons.push(person);
  }

  for (const n of famNodes) {
    const id = newId("union");
    famIdMap.set(n.xref!, id);
    const husb = findChild(n, "HUSB")?.value;
    const wife = findChild(n, "WIFE")?.value;
    const chil = findChildren(n, "CHIL");
    const marr = findChild(n, "MARR");
    const div = findChild(n, "DIV");

    const partenaires = [husb, wife]
      .filter((x): x is string => !!x)
      .map((xref) => indiIdMap.get(xref))
      .filter((x): x is string => !!x);

    let type: TypeUnion = "inconnu";
    if (div) type = "divorce";
    else if (marr) type = "mariage";

    const union: Union = {
      id,
      partenaires,
      type,
      dateDébut: marr ? isoFromGedcomDate(findChild(marr, "DATE")?.value ?? "") : undefined,
      lieu: marr ? findChild(marr, "PLAC")?.value : undefined,
      dateFin: div ? isoFromGedcomDate(findChild(div, "DATE")?.value ?? "") : undefined,
      enfants: chil
        .map((c) => c.value && indiIdMap.get(c.value))
        .filter((x): x is string => !!x)
        .map((personId) => ({ personId, lien: "biologique" as const })),
    };
    gene.unions.push(union);

    for (const pid of partenaires) {
      const p = gene.persons.find((pp) => pp.id === pid);
      if (p) p.unions.push(id);
    }
    for (const e of union.enfants) {
      const p = gene.persons.find((pp) => pp.id === e.personId);
      if (p) p.unionParentale = id;
    }
  }

  gene.version = GENE_FORMAT_VERSION;
  return gene;
}
