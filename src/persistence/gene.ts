import type { GeneFile } from "../types/model";
import { GENE_FORMAT_VERSION } from "../types/model";

export function serializeGeneFile(gene: GeneFile): string {
  return JSON.stringify(gene, null, 2);
}

export function parseGeneFile(text: string): GeneFile {
  const data = JSON.parse(text);
  if (typeof data !== "object" || data === null) {
    throw new Error("Fichier .gene invalide : contenu non reconnu.");
  }
  if (!Array.isArray(data.persons) || !Array.isArray(data.unions)) {
    throw new Error("Fichier .gene invalide : persons/unions manquants.");
  }
  if (typeof data.version !== "number") {
    data.version = GENE_FORMAT_VERSION;
  }
  if (!data.meta) {
    data.meta = {
      titre: "Arbre importé",
      crééLe: new Date().toISOString(),
      modifiéLe: new Date().toISOString(),
    };
  }
  if (!data.vueParDéfaut) {
    data.vueParDéfaut = { mode: "arbre", zoom: 1, pan: { x: 0, y: 0 } };
  }
  // rétro-compatibilité : s'assurer que chaque personne a les champs requis
  for (const p of data.persons) {
    if (!Array.isArray(p.champsPersonnalisés)) p.champsPersonnalisés = [];
    if (!Array.isArray(p.unions)) p.unions = [];
    if (typeof p.vivant !== "boolean") p.vivant = !p.dateDécès;
  }
  for (const u of data.unions) {
    if (!Array.isArray(u.enfants)) u.enfants = [];
    if (!Array.isArray(u.partenaires)) u.partenaires = [];
    if (!u.type) u.type = "inconnu";
  }
  return data as GeneFile;
}

export function downloadGeneFile(gene: GeneFile, fileName: string) {
  const blob = new Blob([serializeGeneFile(gene)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName.endsWith(".gene") ? fileName : `${fileName}.gene`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
