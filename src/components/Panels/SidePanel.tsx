import { useEffect, useMemo, useState } from "react";
import { useTreeStore, getAncestorIds } from "../../store/treeStore";
import { AddParentsDialog } from "../Dialogs/AddParentsDialog";
import { AddSiblingDialog } from "../Dialogs/AddSiblingDialog";
import { AddSpouseDialog } from "../Dialogs/AddSpouseDialog";
import { AddChildDialog } from "../Dialogs/AddChildDialog";
import { ConfirmDialog } from "../Dialogs/ConfirmDialog";
import { PersonRefPicker } from "../Dialogs/PersonRefPicker";
import { PartialDateInput } from "../Dialogs/PartialDateInput";
import type { PersonRef, TreeDoc } from "../../store/treeStore";
import type { LayoutResult } from "../../layout/types";
import { fuzzyScore } from "../../utils/fuzzy";
import { computeRelationship, type KinshipPath } from "../../utils/kinship";
import { FamilySheetView } from "./FamilySheetView";

/** Situe une personne dans la profondeur de l'arbre : sa génération absolue
 * (depuis la racine), sa distance à la rangée la plus basse de tout l'arbre,
 * et — au choix — l'écart de génération avec une autre personne recherchée
 * à la volée. */
function GenerationInfo({
  personId,
  doc,
  layout,
  onShowPath,
}: {
  personId: string;
  doc: TreeDoc;
  layout: LayoutResult | null;
  onShowPath: (path: KinshipPath) => void;
}) {
  const [compareQuery, setCompareQuery] = useState("");
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareId, setCompareId] = useState<string | null>(null);

  const compareResults = useMemo(() => {
    if (compareQuery.trim().length === 0) return [];
    return Object.values(doc.persons)
      .filter((p) => p.id !== personId)
      .map((p) => ({ p, score: fuzzyScore(compareQuery, `${p.prénom} ${p.nom}`) }))
      .filter((r): r is { p: (typeof doc.persons)[string]; score: number } => r.score !== null)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);
  }, [doc.persons, compareQuery, personId]);

  if (!layout) return null;
  const node = layout.nodes.find((n) => n.id === personId);
  if (!node) return null;
  const genCount = layout.generationCount;
  const fromBottom = genCount - 1 - node.generation;
  const comparePerson = compareId ? doc.persons[compareId] : null;
  const compareNode = compareId ? layout.nodes.find((n) => n.id === compareId) : null;
  const delta = compareNode ? compareNode.generation - node.generation : null;
  const relationship = compareId ? computeRelationship(doc, personId, compareId) : null;

  return (
    <div
      style={{
        fontSize: 12,
        color: "var(--text-muted)",
        border: "1px solid var(--border)",
        borderRadius: 8,
        padding: 8,
        marginBottom: 4,
      }}
    >
      <div>
        Génération <strong style={{ color: "var(--text)" }}>{node.generation}</strong> sur {genCount} (depuis la racine)
      </div>
      <div>
        {fromBottom} génération{fromBottom !== 1 ? "s" : ""} au-dessus de la rangée la plus basse de l'arbre
      </div>
      <div style={{ marginTop: 6, position: "relative" }}>
        <input
          placeholder="Lien de parenté avec…"
          value={comparePerson ? `${comparePerson.prénom} ${comparePerson.nom}` : compareQuery}
          onChange={(e) => {
            setCompareId(null);
            setCompareQuery(e.target.value);
            setCompareOpen(true);
          }}
          onFocus={() => setCompareOpen(true)}
          onBlur={() => setTimeout(() => setCompareOpen(false), 150)}
        />
        {compareOpen && compareResults.length > 0 && (
          <div className="search-results" style={{ position: "static", marginTop: 4 }}>
            {compareResults.map(({ p }) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setCompareId(p.id);
                  setCompareQuery("");
                  setCompareOpen(false);
                }}
              >
                {p.prénom} {p.nom}
              </button>
            ))}
          </div>
        )}
      </div>
      {comparePerson && relationship && (
        <div style={{ marginTop: 4 }}>
          <strong style={{ color: "var(--text)" }}>
            {comparePerson.prénom} {comparePerson.nom}
          </strong>{" "}
          : {relationship.label.toLowerCase()}
          {relationship.detail && ` (${relationship.detail})`}
        </div>
      )}
      {comparePerson && delta !== null && (
        <div style={{ marginTop: 2 }}>
          {delta === 0
            ? `Même génération.`
            : delta > 0
              ? `${delta} génération${delta > 1 ? "s" : ""} plus bas (plus jeune) dans l'arbre.`
              : `${-delta} génération${-delta > 1 ? "s" : ""} plus haut (plus ancien) dans l'arbre.`}
        </div>
      )}
      {comparePerson && relationship?.path && (
        <button
          className="btn"
          style={{ marginTop: 6, fontSize: 12, padding: "4px 8px" }}
          onClick={() => onShowPath(relationship.path!)}
        >
          🔗 Afficher le chemin sur l'arbre
        </button>
      )}
    </div>
  );
}

type DialogKind =
  | "parents"
  | "sibling"
  | "spouse"
  | "child"
  | "deletePerson"
  | "deleteUnion"
  | "confirmAncestorsDeceased"
  | null;

export function SidePanel({
  onClose,
  layout,
  onShowPath,
  onReveal,
}: {
  onClose: () => void;
  layout: LayoutResult | null;
  onShowPath: (path: KinshipPath) => void;
  /** Recentre la vue sur le nœud dont l'id est passé (sans changer la
   * sélection) — appelé après création d'un proche pour ne pas le perdre
   * hors champ. */
  onReveal: (id: string) => void;
}) {
  const doc = useTreeStore((s) => s.doc);
  const selectedId = useTreeStore((s) => s.selectedPersonId);
  const setSelected = useTreeStore((s) => s.setSelected);
  const updatePerson = useTreeStore((s) => s.updatePerson);
  const deletePerson = useTreeStore((s) => s.deletePerson);
  const markAncestorsDeceased = useTreeStore((s) => s.markAncestorsDeceased);
  const updateUnion = useTreeStore((s) => s.updateUnion);
  const deleteUnion = useTreeStore((s) => s.deleteUnion);
  const attachPartnerToUnion = useTreeStore((s) => s.attachPartnerToUnion);
  const [openDialog, setOpenDialog] = useState<DialogKind>(null);
  const [familySheetOpen, setFamilySheetOpen] = useState(false);
  const [newPartner, setNewPartner] = useState<PersonRef>({ prénom: "", nom: "" });

  // Raccourcis clavier pour créer rapidement un proche de la personne
  // sélectionnée (cf. panneau Paramètres pour la liste complète). Ignorés
  // tant qu'un champ de texte a le focus (pour ne pas interférer avec la
  // saisie, ex. taper "café" ne doit pas ouvrir "+ Conjoint" au "c"), tant
  // qu'un modificateur est utilisé (laisse Ctrl+Z etc. tranquilles), ou
  // tant qu'un dialogue est déjà ouvert.
  useEffect(() => {
    const selectedPerson = selectedId ? doc.persons[selectedId] : undefined;
    if (!selectedPerson) return;
    function onKeyDown(e: KeyboardEvent) {
      if (openDialog) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
      switch (e.key) {
        case "p":
        case "P":
          if (!selectedPerson!.unionParentale) {
            e.preventDefault();
            setOpenDialog("parents");
          }
          break;
        case "f":
        case "F":
          e.preventDefault();
          setOpenDialog("sibling");
          break;
        case "c":
        case "C":
          e.preventDefault();
          setOpenDialog("spouse");
          break;
        case "e":
        case "E":
          e.preventDefault();
          setOpenDialog("child");
          break;
        case "Delete":
        case "Backspace":
          e.preventDefault();
          setOpenDialog("deletePerson");
          break;
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedId, doc, openDialog]);

  if (!selectedId) return null;
  const person = doc.persons[selectedId];
  const union = !person ? doc.unions[selectedId] : null;

  if (person) {
    return (
      <aside className="side-panel" aria-label="Détails de la personne">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2>{person.prénom} {person.nom || ""}</h2>
          <button className="btn" onClick={onClose} aria-label="Fermer le panneau">✕</button>
        </div>

        <GenerationInfo personId={person.id} doc={doc} layout={layout} onShowPath={onShowPath} />

        <div className="field-row">
          Prénom
          <input
            value={person.prénom}
            onChange={(e) => updatePerson(person.id, { prénom: e.target.value })}
          />
        </div>
        <div className="field-row">
          Nom
          <input
            value={person.nom}
            onChange={(e) => updatePerson(person.id, { nom: e.target.value })}
          />
        </div>
        <div className="field-row">
          Nom de naissance
          <input
            value={person.nomDeNaissance ?? ""}
            onChange={(e) => updatePerson(person.id, { nomDeNaissance: e.target.value })}
          />
        </div>
        <div className="field-row">
          Sexe
          <select
            value={person.sexe}
            onChange={(e) => updatePerson(person.id, { sexe: e.target.value as any })}
          >
            <option value="inconnu">Inconnu</option>
            <option value="F">Femme</option>
            <option value="M">Homme</option>
            <option value="X">Autre</option>
          </select>
        </div>
        <div className="field-row">
          Date de naissance
          <PartialDateInput
            key={`naissance-${person.id}`}
            ariaLabel="Date de naissance"
            value={person.dateNaissance}
            onChange={(dateNaissance) => updatePerson(person.id, { dateNaissance })}
          />
        </div>
        <div className="field-row">
          Lieu de naissance
          <input
            value={person.lieuNaissance ?? ""}
            onChange={(e) => updatePerson(person.id, { lieuNaissance: e.target.value })}
          />
        </div>
        <div className="field-row">
          <label style={{ display: "flex", gap: 6, alignItems: "center", flexDirection: "row" }}>
            <input
              type="checkbox"
              checked={!person.vivant}
              onChange={(e) => {
                const nowDeceased = e.target.checked;
                updatePerson(person.id, { vivant: !nowDeceased });
                if (nowDeceased && getAncestorIds(doc, person.id).length > 0) {
                  setOpenDialog("confirmAncestorsDeceased");
                }
              }}
            />
            Décédé(e)
          </label>
        </div>
        {!person.vivant && (
          <>
            <div className="field-row">
              Date de décès
              <PartialDateInput
                key={`deces-${person.id}`}
                ariaLabel="Date de décès"
                value={person.dateDécès}
                onChange={(dateDécès) => updatePerson(person.id, { dateDécès })}
              />
            </div>
            <div className="field-row">
              Lieu de décès
              <input
                value={person.lieuDécès ?? ""}
                onChange={(e) => updatePerson(person.id, { lieuDécès: e.target.value })}
              />
            </div>
          </>
        )}
        <div className="field-row">
          Profession
          <input
            value={person.profession ?? ""}
            onChange={(e) => updatePerson(person.id, { profession: e.target.value })}
          />
        </div>
        <div className="field-row">
          Notes
          <textarea
            rows={3}
            value={person.notes ?? ""}
            onChange={(e) => updatePerson(person.id, { notes: e.target.value })}
          />
        </div>

        <div className="action-grid">
          <button className="btn" disabled={!!person.unionParentale} title="Raccourci : P" onClick={() => setOpenDialog("parents")}>
            + Parents
          </button>
          <button className="btn" title="Raccourci : F" onClick={() => setOpenDialog("sibling")}>
            + Frère/sœur
          </button>
          <button className="btn" title="Raccourci : C" onClick={() => setOpenDialog("spouse")}>
            + Conjoint
          </button>
          <button className="btn" title="Raccourci : E" onClick={() => setOpenDialog("child")}>
            + Enfant
          </button>
        </div>
        <button className="btn" onClick={() => setFamilySheetOpen(true)}>
          🖨 Fiche familiale imprimable
        </button>
        <button className="btn btn-danger" title="Raccourci : Suppr" onClick={() => setOpenDialog("deletePerson")}>
          Supprimer cette personne
        </button>

        {openDialog === "parents" && (
          <AddParentsDialog personId={person.id} onClose={() => setOpenDialog(null)} onCreated={onReveal} />
        )}
        {openDialog === "sibling" && (
          <AddSiblingDialog personId={person.id} onClose={() => setOpenDialog(null)} onCreated={onReveal} />
        )}
        {openDialog === "spouse" && (
          <AddSpouseDialog personId={person.id} onClose={() => setOpenDialog(null)} onCreated={onReveal} />
        )}
        {openDialog === "child" && (
          <AddChildDialog personId={person.id} onClose={() => setOpenDialog(null)} onCreated={onReveal} />
        )}
        {openDialog === "deletePerson" && (
          <ConfirmDialog
            title="Supprimer cette personne"
            message={`Supprimer ${person.prénom} ${person.nom} ? Les unions qui n'ont plus ni partenaire ni enfant seront également supprimées.`}
            confirmLabel="Supprimer"
            onConfirm={() => {
              deletePerson(person.id);
              setSelected(null);
            }}
            onClose={() => setOpenDialog(null)}
          />
        )}
        {openDialog === "confirmAncestorsDeceased" && (
          <ConfirmDialog
            title="Marquer les ancêtres comme décédés"
            message={`${person.prénom} vient d'être marqué·e décédé·e. Marquer aussi les ${
              getAncestorIds(doc, person.id).length
            } ancêtre(s) connu(s) (parents, grands-parents… et leurs conjoint·e·s) comme décédé·e·s ?`}
            confirmLabel="Oui, marquer les ancêtres"
            danger={false}
            onConfirm={() => markAncestorsDeceased(person.id)}
            onClose={() => setOpenDialog(null)}
          />
        )}
        {familySheetOpen && (
          <FamilySheetView doc={doc} personId={person.id} onClose={() => setFamilySheetOpen(false)} />
        )}
      </aside>
    );
  }

  if (union) {
    return (
      <aside className="side-panel" aria-label="Détails de l'union">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2>Union</h2>
          <button className="btn" onClick={onClose} aria-label="Fermer le panneau">✕</button>
        </div>
        <div className="field-row">
          Type
          <select value={union.type} onChange={(e) => updateUnion(union.id, { type: e.target.value as any })}>
            <option value="mariage">Mariage</option>
            <option value="union libre">Union libre</option>
            <option value="divorce">Divorce</option>
            <option value="inconnu">Inconnu</option>
          </select>
        </div>
        <div className="field-row">
          Date de début
          <PartialDateInput
            key={`debut-${union.id}`}
            ariaLabel="Date de début"
            value={union.dateDébut}
            onChange={(dateDébut) => updateUnion(union.id, { dateDébut })}
          />
        </div>
        <div className="field-row">
          Date de fin
          <PartialDateInput
            key={`fin-${union.id}`}
            ariaLabel="Date de fin"
            value={union.dateFin}
            onChange={(dateFin) => updateUnion(union.id, { dateFin })}
          />
        </div>
        <div className="field-row">
          Lieu
          <input
            value={union.lieu ?? ""}
            onChange={(e) => updateUnion(union.id, { lieu: e.target.value })}
          />
        </div>

        <div>
          <strong style={{ fontSize: 12 }}>Partenaires</strong>
          <ul style={{ fontSize: 13, paddingLeft: 18 }}>
            {union.partenaires.map((pid) => (
              <li key={pid}>{doc.persons[pid]?.prénom} {doc.persons[pid]?.nom}</li>
            ))}
          </ul>
          {union.partenaires.length < 2 && (
            <PersonRefPicker
              allPersons={Object.values(doc.persons)}
              excludeIds={new Set(union.partenaires)}
              label="Rattacher un partenaire"
              value={newPartner}
              onChange={setNewPartner}
            />
          )}
          {union.partenaires.length < 2 && (
            <button
              className="btn"
              style={{ marginTop: 6 }}
              onClick={() => {
                attachPartnerToUnion(union.id, newPartner);
                setNewPartner({ prénom: "", nom: "" });
              }}
            >
              Rattacher
            </button>
          )}
        </div>

        <div>
          <strong style={{ fontSize: 12 }}>Enfants</strong>
          <ul style={{ fontSize: 13, paddingLeft: 18 }}>
            {union.enfants.map((e) => (
              <li key={e.personId}>
                {doc.persons[e.personId]?.prénom} {doc.persons[e.personId]?.nom}
                {e.lien !== "biologique" && <span className="badge" style={{ marginLeft: 6 }}>{e.lien}</span>}
              </li>
            ))}
          </ul>
        </div>

        <button className="btn btn-danger" onClick={() => setOpenDialog("deleteUnion")}>
          Supprimer cette union
        </button>
        {openDialog === "deleteUnion" && (
          <ConfirmDialog
            title="Supprimer cette union"
            message="Supprimer cette union ? Les enfants perdront leur rattachement à ces parents."
            confirmLabel="Supprimer"
            onConfirm={() => {
              deleteUnion(union.id);
              setSelected(null);
            }}
            onClose={() => setOpenDialog(null)}
          />
        )}
      </aside>
    );
  }

  return null;
}
