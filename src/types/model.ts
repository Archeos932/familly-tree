/**
 * Modèle de données du graphe généalogique.
 *
 * Graphe biparti : Person <-> Union. Aucun lien "père/mère" n'est jamais
 * stocké directement sur une personne : tout passe par les Unions. Une
 * personne connaît seulement l'id de son "unionParentale" (l'union dont
 * elle est un enfant) et la liste des unions dont elle est partenaire.
 */

export type Sexe = "F" | "M" | "X" | "inconnu";

export type TypeUnion = "mariage" | "union libre" | "divorce" | "inconnu";

export type LienFiliation = "biologique" | "adopté" | "reconnu";

export interface ChampPersonnalise {
  clé: string;
  valeur: string;
}

export interface Person {
  id: string;
  prénom: string;
  nom: string;
  nomDeNaissance?: string;
  sexe: Sexe;
  dateNaissance?: string; // ISO 8601 partiel autorisé ("1923", "1923-05", "1923-05-14")
  lieuNaissance?: string;
  dateDécès?: string;
  lieuDécès?: string;
  vivant: boolean;
  photo?: string; // dataURL
  profession?: string;
  notes?: string;
  champsPersonnalisés: ChampPersonnalise[];

  /** ids des Union dont cette personne est partenaire (0..n) */
  unions: string[];
  /** l'union dont cette personne est un enfant biologique/adopté/reconnu (0 ou 1) */
  unionParentale?: string;
  /** marqueur jumeaux : id partagé entre tous les jumeaux d'une même fratrie */
  groupeJumeaux?: string;
}

export interface EnfantRef {
  personId: string;
  lien: LienFiliation;
}

export interface Union {
  id: string;
  partenaires: string[]; // 1 (parent unique / partenaire inconnu) ou 2 ids Person
  type: TypeUnion;
  dateDébut?: string;
  dateFin?: string;
  lieu?: string;
  enfants: EnfantRef[];
}

export interface TreeMeta {
  titre: string;
  crééLe: string;
  modifiéLe: string;
  auteur?: string;
}

export interface VueParDéfaut {
  mode: "arbre" | "ascendance" | "descendance";
  personneFocalId?: string;
  zoom: number;
  pan: { x: number; y: number };
}

export interface GeneFile {
  version: number;
  meta: TreeMeta;
  persons: Person[];
  unions: Union[];
  vueParDéfaut: VueParDéfaut;
}

export const GENE_FORMAT_VERSION = 1;

export function createEmptyGeneFile(titre = "Nouvel arbre"): GeneFile {
  const now = new Date().toISOString();
  return {
    version: GENE_FORMAT_VERSION,
    meta: { titre, crééLe: now, modifiéLe: now },
    persons: [],
    unions: [],
    vueParDéfaut: { mode: "arbre", zoom: 1, pan: { x: 0, y: 0 } },
  };
}
