import { useMemo, useState } from "react";
import { Dialog } from "../Dialogs/Dialog";
import { useTreeStore } from "../../store/treeStore";
import { findNameClusters, type NameCluster } from "../../utils/nameVariants";

const FIELD_LABEL: Record<NameCluster["field"], string> = { nom: "Nom", prénom: "Prénom" };

function ClusterRow({ cluster, index }: { cluster: NameCluster; index: number }) {
  // Uniformiser met à jour le store, ce qui recalcule `clusters` dans le
  // parent (dépendance sur `persons`) : ce groupe, désormais résolu (une
  // seule orthographe restante), disparaît de la liste au rendu suivant —
  // pas besoin d'état local pour le masquer soi-même.
  const renamePersons = useTreeStore((s) => s.renamePersons);
  const [value, setValue] = useState(cluster.suggested);
  const totalPeople = cluster.variants.reduce((a, v) => a + v.personIds.length, 0);

  return (
    <div className="name-cluster-row">
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span className={`name-cluster-badge ${cluster.confidence}`}>
          {cluster.confidence === "identique" ? "Casse/accents" : "Orthographe proche"}
        </span>
        <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{FIELD_LABEL[cluster.field]}</span>
      </div>
      <ul className="name-cluster-variants">
        {cluster.variants.map((v) => (
          <li key={v.value}>
            « {v.value} » — {v.personIds.length} personne{v.personIds.length > 1 ? "s" : ""}
          </li>
        ))}
      </ul>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-label={`Orthographe à retenir pour le groupe ${index + 1}`}
          style={{ flex: 1 }}
        />
        <button
          className="btn btn-primary"
          disabled={!value.trim()}
          onClick={() => {
            const allIds = cluster.variants.flatMap((v) => v.personIds);
            renamePersons(allIds, cluster.field, value.trim());
          }}
        >
          Uniformiser ({totalPeople})
        </button>
      </div>
    </div>
  );
}

export function NameVariantsPanel({ onClose }: { onClose: () => void }) {
  const persons = useTreeStore((s) => s.doc.persons);

  const clusters = useMemo(() => {
    const values = Object.values(persons);
    const noms = findNameClusters(values, "nom");
    const prénoms = findNameClusters(values, "prénom");
    return [...noms, ...prénoms].sort((a, b) => (a.confidence === b.confidence ? 0 : a.confidence === "identique" ? -1 : 1));
  }, [persons]);

  return (
    <Dialog title="Noms similaires" onClose={onClose} wide>
      <p style={{ fontSize: 12, color: "var(--text-muted)", margin: 0 }}>
        Repère les prénoms/noms qui semblent être la même valeur saisie différemment (casse, accents, ou orthographe
        très proche) et propose de les uniformiser. Rien n'est modifié tant que vous ne cliquez pas sur «
        Uniformiser » pour un groupe donné ; chaque uniformisation s'annule d'un coup avec Ctrl/Cmd+Z.
      </p>
      {clusters.length === 0 ? (
        <p style={{ color: "var(--text-muted)", fontSize: 13 }}>
          ✅ Aucune variante de nom détectée pour l'instant.
        </p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10, maxHeight: "60vh", overflowY: "auto" }}>
          {clusters.map((cluster, i) => (
            <ClusterRow key={`${cluster.field}-${cluster.variants.map((v) => v.value).join("|")}`} cluster={cluster} index={i} />
          ))}
        </div>
      )}
    </Dialog>
  );
}
