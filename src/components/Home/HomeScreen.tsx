import { useEffect, useRef, useState } from "react";
import { listRecentProjects, type RecentProject } from "../../persistence/indexeddb";
import { parseGeneFile } from "../../persistence/gene";
import { importGedcom } from "../../persistence/gedcom";
import { newId } from "../../utils/id";
import { findLikelyDuplicates, type DuplicatePair } from "../../utils/duplicates";
import { DuplicateWarningDialog } from "../Dialogs/DuplicateWarningDialog";
import type { GeneFile } from "../../types/model";

export function HomeScreen({
  onOpen,
  onNew,
}: {
  onOpen: (gene: GeneFile, projectId: string, fileName: string | null) => void;
  onNew: (titre: string) => void;
}) {
  const [recent, setRecent] = useState<RecentProject[]>([]);
  const [dragging, setDragging] = useState(false);
  const [pendingImport, setPendingImport] = useState<{
    gene: GeneFile;
    fileName: string | null;
    duplicates: DuplicatePair[];
  } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    listRecentProjects().then(setRecent);
  }, []);

  async function handleFile(file: File) {
    const text = await file.text();
    const isGedcom = /\.ged$/i.test(file.name) || /^0 HEAD/m.test(text);
    const gene = isGedcom ? importGedcom(text) : parseGeneFile(text);
    const fileName = isGedcom ? null : file.name;
    if (isGedcom) {
      const duplicates = findLikelyDuplicates(gene.persons);
      if (duplicates.length > 0) {
        setPendingImport({ gene, fileName, duplicates });
        return;
      }
    }
    onOpen(gene, newId("project"), fileName);
  }

  return (
    <div className="home-screen">
      <div className="home-card">
        <h1 style={{ margin: 0, fontSize: 20 }}>Arbre généalogique</h1>

        {recent.length > 0 && (
          <div>
            <strong style={{ fontSize: 13 }}>Reprendre un arbre récent</strong>
            <div className="recent-list" style={{ marginTop: 8 }}>
              {recent.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className="recent-item"
                  onClick={() => onOpen(r.gene, r.id, null)}
                >
                  <span>« {r.titre} »</span>
                  <span className="badge">{new Date(r.modifiéLe).toLocaleDateString()}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div
          className={`dropzone${dragging ? " dragging" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const file = e.dataTransfer.files[0];
            if (file) handleFile(file);
          }}
        >
          Glissez-déposez un fichier .gene ou .ged ici
        </div>

        <div className="toolbar-group" style={{ justifyContent: "center" }}>
          <button className="btn" onClick={() => inputRef.current?.click()}>
            Ouvrir un fichier
          </button>
          <button className="btn btn-primary" onClick={() => onNew("Nouvel arbre")}>
            Nouvel arbre
          </button>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept=".gene,.json,.ged"
          style={{ display: "none" }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleFile(file);
            e.target.value = "";
          }}
        />
      </div>
      {pendingImport && (
        <DuplicateWarningDialog
          pairs={pendingImport.duplicates}
          onCancel={() => setPendingImport(null)}
          onContinue={() => {
            onOpen(pendingImport.gene, newId("project"), pendingImport.fileName);
            setPendingImport(null);
          }}
        />
      )}
    </div>
  );
}
