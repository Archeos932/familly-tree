import { create } from "zustand";
import { produce } from "immer";
import type {
  ChampPersonnalise,
  GeneFile,
  Person,
  Sexe,
  TypeUnion,
  Union,
} from "../types/model";
import { createEmptyGeneFile, GENE_FORMAT_VERSION } from "../types/model";
import { newId } from "../utils/id";
import { findLivingBornBeforeYear } from "../utils/deceasedRule";

export interface TreeDoc {
  meta: GeneFile["meta"];
  persons: Record<string, Person>;
  unions: Record<string, Union>;
  vueParDéfaut: GeneFile["vueParDéfaut"];
}

export type NewPersonInput = Partial<
  Pick<
    Person,
    | "prénom"
    | "nom"
    | "nomDeNaissance"
    | "sexe"
    | "dateNaissance"
    | "lieuNaissance"
    | "dateDécès"
    | "lieuDécès"
    | "vivant"
    | "photo"
    | "profession"
    | "notes"
    | "groupeJumeaux"
  >
>;

export type PersonRef = { existingId: string } | NewPersonInput;

function isExisting(ref: PersonRef): ref is { existingId: string } {
  return typeof (ref as any).existingId === "string";
}

function docFromGene(gene: GeneFile): TreeDoc {
  const persons: Record<string, Person> = {};
  for (const p of gene.persons) persons[p.id] = p;
  const unions: Record<string, Union> = {};
  for (const u of gene.unions) unions[u.id] = u;
  return { meta: gene.meta, persons, unions, vueParDéfaut: gene.vueParDéfaut };
}

function emptyDoc(titre = "Nouvel arbre"): TreeDoc {
  return docFromGene(createEmptyGeneFile(titre));
}

export function docToGeneFile(doc: TreeDoc): GeneFile {
  return {
    version: GENE_FORMAT_VERSION,
    meta: doc.meta,
    persons: Object.values(doc.persons),
    unions: Object.values(doc.unions),
    vueParDéfaut: doc.vueParDéfaut,
  };
}

interface HistoryEntry {
  doc: TreeDoc;
}

export type ViewMode = "arbre" | "ascendance" | "descendance";

export interface TreeState {
  doc: TreeDoc;
  past: HistoryEntry[];
  future: HistoryEntry[];

  // UI
  selectedPersonId: string | null;
  viewMode: ViewMode;
  focalPersonId: string | null;
  searchQuery: string;
  theme: "clair" | "sombre";
  fileName: string | null;
  dirty: boolean;

  // --- mutation helpers ---
  mutate: (recipe: (draft: TreeDoc) => void) => void;
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;

  // --- lifecycle ---
  newTree: (titre?: string) => void;
  loadGeneFile: (gene: GeneFile, fileName?: string | null) => void;
  markSaved: (fileName?: string | null) => void;

  // --- UI setters ---
  setSelected: (id: string | null) => void;
  setViewMode: (mode: ViewMode) => void;
  setFocalPerson: (id: string | null) => void;
  setSearchQuery: (q: string) => void;
  setTheme: (t: "clair" | "sombre") => void;

  // --- domain actions ---
  addRootPerson: (props: NewPersonInput) => string;
  updatePerson: (id: string, patch: Partial<Person>) => void;
  deletePerson: (id: string) => void;
  /** Marque décédé·e·s tous les ancêtres connus d'une personne (parents,
   * grands-parents… et leurs conjoint·e·s à chaque génération). */
  markAncestorsDeceased: (personId: string) => void;
  /** Marque décédé·e·s toutes les personnes actuellement vivantes nées
   * avant `year` (année strictement inférieure) — renvoie le nombre de
   * personnes concernées. Un seul niveau d'annulation pour toute
   * l'opération. */
  markBornBeforeAsDeceased: (year: number) => number;
  /** Réécrit le prénom ou le nom de plusieurs personnes vers la même
   * valeur (ex. uniformiser "Dupont"/"DUPONT"/"Dupond" vers "Dupont") — un
   * seul niveau d'annulation pour toute l'opération. */
  renamePersons: (personIds: string[], field: "nom" | "prénom", value: string) => void;
  setCustomField: (personId: string, champ: ChampPersonnalise) => void;
  removeCustomField: (personId: string, clé: string) => void;

  addParents: (
    childId: string,
    parentA: PersonRef,
    parentB: PersonRef | null,
    type: TypeUnion
  ) => string;

  addSpouse: (
    personId: string,
    spouse: PersonRef,
    type: TypeUnion,
    dateDébut?: string,
    dateFin?: string
  ) => string;

  /** Crée une union "parent unique" (un seul partenaire connu) pour pouvoir
   * y rattacher un enfant sans conjoint. */
  createSoloUnion: (personId: string) => string;

  addChildToUnion: (
    unionId: string,
    child: PersonRef,
    lien: "biologique" | "adopté" | "reconnu"
  ) => string;

  attachPartnerToUnion: (unionId: string, partner: PersonRef) => string;

  addSiblingSameParents: (childId: string, sibling: PersonRef) => string | null;
  addHalfSibling: (
    childId: string,
    keepParentId: string,
    otherParent: PersonRef,
    sibling: PersonRef,
    type: TypeUnion
  ) => string;
  addSiblingNewParents: (
    childId: string,
    parentA: PersonRef,
    parentB: PersonRef | null,
    sibling: PersonRef,
    type: TypeUnion
  ) => string;

  updateUnion: (id: string, patch: Partial<Union>) => void;
  deleteUnion: (id: string) => void;
  detachChildFromUnion: (unionId: string, personId: string) => void;
  detachPartnerFromUnion: (unionId: string, personId: string) => void;
}

function resolvePerson(
  draft: TreeDoc,
  ref: PersonRef
): string {
  if (isExisting(ref)) {
    if (!draft.persons[ref.existingId]) {
      throw new Error(`Personne inconnue: ${ref.existingId}`);
    }
    return ref.existingId;
  }
  const id = newId("person");
  const person: Person = {
    id,
    prénom: ref.prénom ?? "",
    nom: ref.nom ?? "",
    nomDeNaissance: ref.nomDeNaissance,
    sexe: (ref.sexe as Sexe) ?? "inconnu",
    dateNaissance: ref.dateNaissance,
    lieuNaissance: ref.lieuNaissance,
    dateDécès: ref.dateDécès,
    lieuDécès: ref.lieuDécès,
    vivant: ref.vivant ?? true,
    photo: ref.photo,
    profession: ref.profession,
    notes: ref.notes,
    champsPersonnalisés: [],
    unions: [],
    groupeJumeaux: ref.groupeJumeaux,
  };
  draft.persons[id] = person;
  return id;
}

function createUnion(
  draft: TreeDoc,
  partenaires: string[],
  type: TypeUnion,
  dateDébut?: string,
  dateFin?: string
): string {
  const id = newId("union");
  draft.unions[id] = {
    id,
    partenaires,
    type,
    dateDébut,
    dateFin,
    enfants: [],
  };
  for (const pid of partenaires) {
    draft.persons[pid].unions.push(id);
  }
  return id;
}

function attachChild(
  draft: TreeDoc,
  unionId: string,
  childId: string,
  lien: "biologique" | "adopté" | "reconnu"
) {
  const union = draft.unions[unionId];
  if (!union.enfants.some((e) => e.personId === childId)) {
    union.enfants.push({ personId: childId, lien });
  }
  draft.persons[childId].unionParentale = unionId;
}

/** Supprime les unions devenues orphelines (0 partenaire ET 0 enfant). */
function cleanupOrphanUnions(draft: TreeDoc) {
  for (const uid of Object.keys(draft.unions)) {
    const u = draft.unions[uid];
    if (u.partenaires.length === 0 && u.enfants.length === 0) {
      delete draft.unions[uid];
    }
  }
}

/** Remonte tout l'arbre des ancêtres connus d'une personne : ses parents,
 * grands-parents… et le/la partenaire de chacun à chaque génération (pas
 * seulement la lignée de sang). Jamais de boucle infinie, même en cas de
 * mariage consanguin (ensemble `seen`). N'inclut jamais la personne de
 * départ elle-même. */
export function getAncestorIds(
  doc: Pick<TreeDoc, "persons" | "unions">,
  personId: string
): string[] {
  const result = new Set<string>();
  const seen = new Set<string>([personId]);
  const queue = [personId];
  while (queue.length > 0) {
    const pid = queue.shift()!;
    const person = doc.persons[pid];
    if (!person?.unionParentale) continue;
    const union = doc.unions[person.unionParentale];
    if (!union) continue;
    for (const partnerId of union.partenaires) {
      result.add(partnerId);
      if (!seen.has(partnerId)) {
        seen.add(partnerId);
        queue.push(partnerId);
      }
    }
  }
  return [...result];
}

export const useTreeStore = create<TreeState>((set, get) => ({
  doc: emptyDoc(),
  past: [],
  future: [],

  selectedPersonId: null,
  viewMode: "arbre",
  focalPersonId: null,
  searchQuery: "",
  theme:
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-color-scheme: dark)").matches
      ? "sombre"
      : "clair",
  fileName: null,
  dirty: false,

  mutate: (recipe) => {
    const { doc, past } = get();
    const nextDoc = produce(doc, (draft) => {
      recipe(draft);
      draft.meta.modifiéLe = new Date().toISOString();
    });
    set({
      doc: nextDoc,
      past: [...past, { doc }],
      future: [],
      dirty: true,
    });
  },

  undo: () => {
    const { past, future, doc } = get();
    if (past.length === 0) return;
    const prev = past[past.length - 1];
    set({
      doc: prev.doc,
      past: past.slice(0, -1),
      future: [{ doc }, ...future],
      dirty: true,
    });
  },
  redo: () => {
    const { past, future, doc } = get();
    if (future.length === 0) return;
    const next = future[0];
    set({
      doc: next.doc,
      past: [...past, { doc }],
      future: future.slice(1),
      dirty: true,
    });
  },
  canUndo: () => get().past.length > 0,
  canRedo: () => get().future.length > 0,

  newTree: (titre) => {
    set({
      doc: emptyDoc(titre),
      past: [],
      future: [],
      selectedPersonId: null,
      fileName: null,
      dirty: false,
    });
  },
  loadGeneFile: (gene, fileName = null) => {
    set({
      doc: docFromGene(gene),
      past: [],
      future: [],
      selectedPersonId: null,
      fileName: fileName ?? null,
      dirty: false,
    });
  },
  markSaved: (fileName) => {
    set({ dirty: false, ...(fileName !== undefined ? { fileName } : {}) });
  },

  setSelected: (id) => set({ selectedPersonId: id }),
  setViewMode: (mode) => set({ viewMode: mode }),
  setFocalPerson: (id) => set({ focalPersonId: id }),
  setSearchQuery: (q) => set({ searchQuery: q }),
  setTheme: (t) => set({ theme: t }),

  addRootPerson: (props) => {
    let id = "";
    get().mutate((draft) => {
      id = resolvePerson(draft, props);
    });
    return id;
  },

  updatePerson: (id, patch) => {
    get().mutate((draft) => {
      Object.assign(draft.persons[id], patch);
    });
  },

  deletePerson: (id) => {
    get().mutate((draft) => {
      const person = draft.persons[id];
      if (!person) return;
      for (const uid of [...person.unions]) {
        const u = draft.unions[uid];
        if (!u) continue;
        u.partenaires = u.partenaires.filter((p) => p !== id);
      }
      if (person.unionParentale) {
        const pu = draft.unions[person.unionParentale];
        if (pu) pu.enfants = pu.enfants.filter((e) => e.personId !== id);
      }
      delete draft.persons[id];
      cleanupOrphanUnions(draft);
    });
  },

  markAncestorsDeceased: (personId) => {
    get().mutate((draft) => {
      for (const id of getAncestorIds(draft, personId)) {
        const p = draft.persons[id];
        if (p) p.vivant = false;
      }
    });
  },

  markBornBeforeAsDeceased: (year) => {
    const ids = findLivingBornBeforeYear(Object.values(get().doc.persons), year);
    if (ids.length > 0) {
      get().mutate((draft) => {
        for (const id of ids) {
          const p = draft.persons[id];
          if (p) p.vivant = false;
        }
      });
    }
    return ids.length;
  },

  renamePersons: (personIds, field, value) => {
    if (personIds.length === 0) return;
    get().mutate((draft) => {
      for (const id of personIds) {
        const p = draft.persons[id];
        if (p) p[field] = value;
      }
    });
  },

  setCustomField: (personId, champ) => {
    get().mutate((draft) => {
      const p = draft.persons[personId];
      const existing = p.champsPersonnalisés.find((c) => c.clé === champ.clé);
      if (existing) existing.valeur = champ.valeur;
      else p.champsPersonnalisés.push(champ);
    });
  },
  removeCustomField: (personId, clé) => {
    get().mutate((draft) => {
      const p = draft.persons[personId];
      p.champsPersonnalisés = p.champsPersonnalisés.filter((c) => c.clé !== clé);
    });
  },

  addParents: (childId, parentA, parentB, type) => {
    let unionId = "";
    get().mutate((draft) => {
      const child = draft.persons[childId];
      if (child.unionParentale) {
        throw new Error("Cette personne a déjà une union parentale.");
      }
      const idA = resolvePerson(draft, parentA);
      const idB = parentB ? resolvePerson(draft, parentB) : undefined;
      const partenaires = idB ? [idA, idB] : [idA];
      unionId = createUnion(draft, partenaires, type);
      attachChild(draft, unionId, childId, "biologique");
    });
    return unionId;
  },

  addSpouse: (personId, spouse, type, dateDébut, dateFin) => {
    let unionId = "";
    get().mutate((draft) => {
      const spouseId = resolvePerson(draft, spouse);
      unionId = createUnion(draft, [personId, spouseId], type, dateDébut, dateFin);
    });
    return unionId;
  },

  createSoloUnion: (personId) => {
    let unionId = "";
    get().mutate((draft) => {
      unionId = createUnion(draft, [personId], "inconnu");
    });
    return unionId;
  },

  addChildToUnion: (unionId, child, lien) => {
    let childId = "";
    get().mutate((draft) => {
      childId = resolvePerson(draft, child);
      attachChild(draft, unionId, childId, lien);
    });
    return childId;
  },

  attachPartnerToUnion: (unionId, partner) => {
    let partnerId = "";
    get().mutate((draft) => {
      partnerId = resolvePerson(draft, partner);
      const u = draft.unions[unionId];
      if (!u.partenaires.includes(partnerId)) {
        u.partenaires.push(partnerId);
        draft.persons[partnerId].unions.push(unionId);
      }
    });
    return partnerId;
  },

  detachChildFromUnion: (unionId, personId) => {
    get().mutate((draft) => {
      const u = draft.unions[unionId];
      u.enfants = u.enfants.filter((e) => e.personId !== personId);
      if (draft.persons[personId]?.unionParentale === unionId) {
        draft.persons[personId].unionParentale = undefined;
      }
      cleanupOrphanUnions(draft);
    });
  },
  detachPartnerFromUnion: (unionId, personId) => {
    get().mutate((draft) => {
      const u = draft.unions[unionId];
      u.partenaires = u.partenaires.filter((p) => p !== personId);
      draft.persons[personId].unions = draft.persons[personId].unions.filter(
        (id) => id !== unionId
      );
      cleanupOrphanUnions(draft);
    });
  },

  addSiblingSameParents: (childId, sibling) => {
    const child = get().doc.persons[childId];
    if (!child?.unionParentale) return null;
    let newSiblingId = "";
    get().mutate((draft) => {
      newSiblingId = resolvePerson(draft, sibling);
      attachChild(draft, child.unionParentale!, newSiblingId, "biologique");
    });
    return newSiblingId;
  },

  addHalfSibling: (childId, keepParentId, otherParent, sibling, type) => {
    let newSiblingId = "";
    get().mutate((draft) => {
      const otherId = resolvePerson(draft, otherParent);
      const unionId = createUnion(draft, [keepParentId, otherId], type);
      newSiblingId = resolvePerson(draft, sibling);
      attachChild(draft, unionId, newSiblingId, "biologique");
    });
    void childId;
    return newSiblingId;
  },

  addSiblingNewParents: (childId, parentA, parentB, sibling, type) => {
    let newSiblingId = "";
    get().mutate((draft) => {
      const idA = resolvePerson(draft, parentA);
      const idB = parentB ? resolvePerson(draft, parentB) : undefined;
      const unionId = createUnion(draft, idB ? [idA, idB] : [idA], type);
      attachChild(draft, unionId, childId, "biologique");
      newSiblingId = resolvePerson(draft, sibling);
      attachChild(draft, unionId, newSiblingId, "biologique");
    });
    return newSiblingId;
  },

  updateUnion: (id, patch) => {
    get().mutate((draft) => {
      Object.assign(draft.unions[id], patch);
    });
  },
  deleteUnion: (id) => {
    get().mutate((draft) => {
      const u = draft.unions[id];
      if (!u) return;
      for (const pid of u.partenaires) {
        const p = draft.persons[pid];
        if (p) p.unions = p.unions.filter((x) => x !== id);
      }
      for (const e of u.enfants) {
        const p = draft.persons[e.personId];
        if (p && p.unionParentale === id) p.unionParentale = undefined;
      }
      delete draft.unions[id];
    });
  },
}));
