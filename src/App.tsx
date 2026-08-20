import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTreeStore, docToGeneFile } from "./store/treeStore";
import type { GeneFile } from "./types/model";
import { Canvas, type GenerationRefMode } from "./components/Canvas/Canvas";
import { SidePanel } from "./components/Panels/SidePanel";
import { SearchBar } from "./components/Panels/SearchBar";
import { Timeline } from "./components/Panels/Timeline";
import { StatsDashboard } from "./components/Panels/StatsDashboard";
import { Settings } from "./components/Panels/Settings";
import { MapView } from "./components/Panels/MapView";
import { ConsistencyCheck } from "./components/Panels/ConsistencyCheck";
import { FanChartView } from "./components/Panels/FanChartView";
import { NameVariantsPanel } from "./components/Panels/NameVariantsPanel";
import { FamiliesPanel } from "./components/Panels/FamiliesPanel";
import { DuplicateWarningDialog } from "./components/Dialogs/DuplicateWarningDialog";
import { findLikelyDuplicates, type DuplicatePair } from "./utils/duplicates";
import { HomeScreen } from "./components/Home/HomeScreen";
import { useTreeLayout } from "./hooks/useTreeLayout";
import {
  buildAscendanceGraph,
  buildDescendanceGraph,
  buildFullGraph,
} from "./layout/subgraph";
import { saveProjectSnapshot } from "./persistence/indexeddb";
import { downloadGeneFile } from "./persistence/gene";
import { exportGedcom, importGedcom } from "./persistence/gedcom";
import { parseGeneFile } from "./persistence/gene";
import { saveGeneFile, hasFileSystemAccess } from "./persistence/fileSystemAccess";
import { exportPngFile, exportSvgFile } from "./persistence/exportImage";
import { newId } from "./utils/id";
import type { KinshipPath } from "./utils/kinship";

export default function App() {
  const doc = useTreeStore((s) => s.doc);
  const selectedPersonId = useTreeStore((s) => s.selectedPersonId);
  const setSelected = useTreeStore((s) => s.setSelected);
  const viewMode = useTreeStore((s) => s.viewMode);
  const setViewMode = useTreeStore((s) => s.setViewMode);
  const focalPersonId = useTreeStore((s) => s.focalPersonId);
  const setFocalPerson = useTreeStore((s) => s.setFocalPerson);
  const theme = useTreeStore((s) => s.theme);
  const setTheme = useTreeStore((s) => s.setTheme);
  const undo = useTreeStore((s) => s.undo);
  const redo = useTreeStore((s) => s.redo);
  const canUndo = useTreeStore((s) => s.canUndo());
  const canRedo = useTreeStore((s) => s.canRedo());
  const addRootPerson = useTreeStore((s) => s.addRootPerson);
  const newTree = useTreeStore((s) => s.newTree);
  const loadGeneFile = useTreeStore((s) => s.loadGeneFile);
  const fileName = useTreeStore((s) => s.fileName);
  const dirty = useTreeStore((s) => s.dirty);
  const markSaved = useTreeStore((s) => s.markSaved);

  const [screen, setScreen] = useState<"home" | "editor">("home");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [focusRequest, setFocusRequest] = useState<{ id: string; token: number } | null>(null);
  const [zoomToFitToken, setZoomToFitToken] = useState(0);
  const [generationMode, setGenerationMode] = useState<GenerationRefMode>("off");
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [consistencyOpen, setConsistencyOpen] = useState(false);
  const [fanChartOpen, setFanChartOpen] = useState(false);
  const [nameVariantsOpen, setNameVariantsOpen] = useState(false);
  const [familiesOpen, setFamiliesOpen] = useState(false);
  const [exportingAll, setExportingAll] = useState(false);
  const [pendingImport, setPendingImport] = useState<{
    gene: GeneFile;
    fileName: string | null;
    duplicates: DuplicatePair[];
  } | null>(null);
  const [highlightedPath, setHighlightedPath] = useState<KinshipPath | null>(null);
  const [reorganizeMessage, setReorganizeMessage] = useState<string | null>(null);
  const reorganizeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [highlightedIds, setHighlightedIds] = useState<Set<string>>(new Set());
  const [dragOverPage, setDragOverPage] = useState(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    return () => {
      if (reorganizeTimeoutRef.current) clearTimeout(reorganizeTimeoutRef.current);
    };
  }, []);

  const graph = useMemo(() => {
    if (viewMode === "ascendance" && focalPersonId) {
      return buildAscendanceGraph(doc, focalPersonId);
    }
    if (viewMode === "descendance" && focalPersonId) {
      return buildDescendanceGraph(doc, focalPersonId);
    }
    return buildFullGraph(doc);
  }, [doc, viewMode, focalPersonId]);

  const { layout, reoptimize } = useTreeLayout(graph);

  // Ajuste automatiquement la vue (comme le bouton "Ajuster la vue") au
  // changement de mode d'affichage (arbre complet / ascendance /
  // descendance) ou de personne focale : le nouveau graphe peut être
  // positionné très différemment de l'ancien (ex. passer d'un arbre entier
  // à la seule ascendance d'une personne), donc rester sur le pan/zoom
  // précédent laisserait souvent une vue vide. On mémorise juste qu'un
  // ajustement est dû, et on ne le déclenche qu'une fois le NOUVEAU layout
  // effectivement disponible (le calcul est débattu, voire délesté à un
  // Web Worker sur les gros arbres — un délai fixe ne serait pas fiable) ;
  // une édition normale de l'arbre (ajout d'une personne…) ne redéclenche
  // rien, seul un changement de mode/personne focale arme la demande.
  const pendingViewFitRef = useRef<string | null>(null);
  useEffect(() => {
    pendingViewFitRef.current = `${viewMode}:${focalPersonId ?? ""}`;
  }, [viewMode, focalPersonId]);
  useEffect(() => {
    if (!layout || pendingViewFitRef.current === null) return;
    pendingViewFitRef.current = null;
    setZoomToFitToken((t) => t + 1);
  }, [layout]);

  // autosauvegarde IndexedDB
  useEffect(() => {
    if (screen !== "editor" || !projectId) return;
    const t = setTimeout(() => {
      saveProjectSnapshot(projectId, docToGeneFile(doc));
    }, 800);
    return () => clearTimeout(t);
  }, [doc, projectId, screen]);

  const openProject = useCallback((gene: GeneFile, id: string, name: string | null) => {
    loadGeneFile(gene, name);
    setProjectId(id);
    setScreen("editor");
    setTimeout(() => setZoomToFitToken((t) => t + 1), 100);
  }, [loadGeneFile]);

  const startNewTree = useCallback((titre: string) => {
    newTree(titre);
    setProjectId(newId("project"));
    setScreen("editor");
  }, [newTree]);

  const handleSave = useCallback(async () => {
    const gene = docToGeneFile(doc);
    const result = await saveGeneFile(gene, fileName ?? doc.meta.titre);
    markSaved(result === "picker" ? (fileName ?? doc.meta.titre) : fileName);
  }, [doc, fileName, markSaved]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const meta = e.ctrlKey || e.metaKey;
      if (!meta) return;
      if (e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((e.key.toLowerCase() === "z" && e.shiftKey) || e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSave();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [undo, redo, handleSave]);

  async function handleDropFile(file: File) {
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
    openProject(gene, newId("project"), fileName);
  }

  useEffect(() => {
    function onDragOver(e: DragEvent) {
      if (e.dataTransfer?.types.includes("Files")) {
        e.preventDefault();
        setDragOverPage(true);
      }
    }
    function onDrop(e: DragEvent) {
      if (e.dataTransfer?.files?.[0]) {
        e.preventDefault();
        setDragOverPage(false);
        handleDropFile(e.dataTransfer.files[0]);
      }
    }
    function onDragLeave() {
      setDragOverPage(false);
    }
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("drop", onDrop);
    window.addEventListener("dragleave", onDragLeave);
    return () => {
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("dragleave", onDragLeave);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleFocusPerson(id: string) {
    setSelected(id);
    setFocusRequest({ id, token: Date.now() });
    setHighlightedIds(new Set([id]));
    setTimeout(() => setHighlightedIds(new Set()), 2500);
  }

  // Après une action qui ajoute quelqu'un (parents/frère-sœur/conjoint·e/
  // enfant depuis le panneau de détails), on s'assure que la vue montre bien
  // le nouveau nœud — sans changer la sélection ni fermer le panneau en
  // cours, contrairement à handleFocusPerson (utilisé par la recherche).
  function handleRevealNode(id: string) {
    setFocusRequest({ id, token: Date.now() });
    setHighlightedIds((prev) => new Set(prev).add(id));
    setTimeout(() => {
      setHighlightedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }, 2500);
  }

  function handleCreateRoot() {
    const id = addRootPerson({ prénom: "Nouvelle", nom: "Personne" });
    handleFocusPerson(id);
  }

  // La disposition (génération, ordre gauche/droite, anti-croisement) est
  // déjà recalculée automatiquement à chaque modification de l'arbre, mais
  // le tri par barycentre peut rester bloqué sur un optimum local (deux
  // branches à barycentre quasi identique, toujours départagées pareil).
  // Ce bouton relance donc l'ordonnancement plusieurs fois avec un léger
  // bruit aléatoire sur les départages (cf. `reoptimize` / `orderingSeed`)
  // et garde le meilleur agencement trouvé — jamais pire que l'agencement
  // automatique, potentiellement avec moins de croisements de traits.
  async function handleReorganize() {
    if (reorganizeTimeoutRef.current) clearTimeout(reorganizeTimeoutRef.current);
    setReorganizeMessage("Recherche du meilleur agencement…");
    const { before, after } = await reoptimize();
    setZoomToFitToken((t) => t + 1);
    setReorganizeMessage(
      after === 0
        ? "Arbre réorganisé — aucun croisement de traits"
        : after < before
          ? `Arbre réorganisé — ${before - after} croisement${before - after > 1 ? "s" : ""} de traits en moins (${after} résiduel${after > 1 ? "s" : ""})`
          : `Arbre réorganisé — ${after} croisement${after > 1 ? "s" : ""} résiduel${after > 1 ? "s" : ""} (déjà optimal)`
    );
    reorganizeTimeoutRef.current = setTimeout(() => setReorganizeMessage(null), 3000);
  }

  function exportBounds() {
    if (!layout) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of layout.nodes) {
      minX = Math.min(minX, n.x - n.width / 2);
      maxX = Math.max(maxX, n.x + n.width / 2);
      minY = Math.min(minY, n.y - n.height / 2);
      maxY = Math.max(maxY, n.y + n.height / 2);
    }
    return { minX, minY, width: maxX - minX, height: maxY - minY };
  }

  // Au-delà de 300 personnes, le canevas n'affiche dans le DOM que les
  // cartes actuellement visibles à l'écran (allègement pour la fluidité du
  // défilement) — sans ça, un export ne recopiait que la portion de
  // l'arbre affichée au moment du clic (les traits de liaison, eux,
  // restaient complets, donnant des exports avec des traits flottant sans
  // leurs cartes). `flushSync` force React à appliquer `forceRenderAll`
  // dans le DOM avant qu'on ne lise `svgRef.current`, pour être sûr que
  // l'export voit bien tout l'arbre.
  async function withFullTreeRendered<T>(fn: () => T | Promise<T>): Promise<T | undefined> {
    if (!svgRef.current) return undefined;
    flushSync(() => setExportingAll(true));
    try {
      return await fn();
    } finally {
      setExportingAll(false);
    }
  }

  async function handleExportSvg() {
    const bounds = exportBounds();
    if (!bounds) return;
    await withFullTreeRendered(() => exportSvgFile(svgRef.current!, bounds, doc.meta.titre));
    setExportMenuOpen(false);
  }

  async function handleExportPng() {
    const bounds = exportBounds();
    if (!bounds) return;
    await withFullTreeRendered(() => exportPngFile(svgRef.current!, bounds, doc.meta.titre));
    setExportMenuOpen(false);
  }

  if (screen === "home") {
    return <HomeScreen onOpen={openProject} onNew={startNewTree} />;
  }

  const canAscDesc = !!selectedPersonId || !!focalPersonId;

  return (
    <div className="app-shell">
      <div className="toolbar" role="toolbar" aria-label="Outils">
        <button className="btn" onClick={() => setScreen("home")}>← Accueil</button>
        <strong style={{ fontSize: 13, maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {doc.meta.titre}{dirty ? " •" : ""}
        </strong>

        <div className="toolbar-group">
          <button className="btn" onClick={undo} disabled={!canUndo} aria-label="Annuler">↶ Annuler</button>
          <button className="btn" onClick={redo} disabled={!canRedo} aria-label="Rétablir">↷ Rétablir</button>
        </div>

        <div className="toolbar-group" role="radiogroup" aria-label="Vue">
          <button
            className="btn"
            aria-pressed={viewMode === "arbre"}
            style={viewMode === "arbre" ? { borderColor: "var(--accent)" } : undefined}
            onClick={() => setViewMode("arbre")}
          >
            Arbre complet
          </button>
          <button
            className="btn"
            aria-pressed={viewMode === "ascendance"}
            disabled={!canAscDesc}
            style={viewMode === "ascendance" ? { borderColor: "var(--accent)" } : undefined}
            onClick={() => {
              if (selectedPersonId) setFocalPerson(selectedPersonId);
              setViewMode("ascendance");
            }}
          >
            Ascendance
          </button>
          <button
            className="btn"
            aria-pressed={viewMode === "descendance"}
            disabled={!canAscDesc}
            style={viewMode === "descendance" ? { borderColor: "var(--accent)" } : undefined}
            onClick={() => {
              if (selectedPersonId) setFocalPerson(selectedPersonId);
              setViewMode("descendance");
            }}
          >
            Descendance
          </button>
        </div>

        <SearchBar onFocusPerson={handleFocusPerson} />

        <button className="btn" onClick={() => setZoomToFitToken((t) => t + 1)}>Ajuster la vue</button>

        <button
          className="btn"
          onClick={handleReorganize}
          title="Recalcule la disposition de l'arbre (hommes à gauche, femmes à droite, familles regroupées) pour limiter les croisements de traits"
        >
          ⤾ Réorganiser
        </button>
        {reorganizeMessage && (
          <span style={{ fontSize: 12, color: "var(--text-muted)", whiteSpace: "nowrap" }}>
            {reorganizeMessage}
          </span>
        )}

        <select
          className="btn"
          aria-label="Repère de génération affiché sur les cartes"
          title="Affiche sur chaque carte à quelle génération elle se trouve : depuis la racine, depuis la rangée la plus basse de l'arbre, ou par écart avec la personne sélectionnée"
          value={generationMode}
          onChange={(e) => setGenerationMode(e.target.value as GenerationRefMode)}
        >
          <option value="off">Génération : masquée</option>
          <option value="root">Génération : depuis la racine</option>
          <option value="leaves">Génération : depuis les feuilles</option>
          <option value="selected">Génération : depuis la sélection</option>
        </select>

        <button className="btn" onClick={() => setTimelineOpen(true)}>🕰 Frise chronologique</button>
        <button className="btn" onClick={() => setStatsOpen(true)}>📊 Statistiques</button>
        <button className="btn" onClick={() => setMapOpen(true)}>🗺 Carte</button>
        <button className="btn" onClick={() => setConsistencyOpen(true)}>🔍 Vérifications</button>
        <button className="btn" onClick={() => setFanChartOpen(true)}>🌀 Éventail</button>
        <button className="btn" onClick={() => setNameVariantsOpen(true)}>🏷 Noms similaires</button>
        <button className="btn" onClick={() => setFamiliesOpen(true)}>🏠 Familles</button>
        <button className="btn" onClick={() => setSettingsOpen(true)}>⚙ Paramètres</button>

        <div className="toolbar-spacer" />

        <button
          className="btn"
          onClick={() => setTheme(theme === "clair" ? "sombre" : "clair")}
          aria-label="Changer de thème"
        >
          {theme === "clair" ? "🌙" : "☀️"}
        </button>

        <button className="btn btn-primary" onClick={handleSave}>
          {hasFileSystemAccess() ? "Enregistrer (Ctrl+S)" : "Télécharger .gene"}
        </button>

        <div style={{ position: "relative" }}>
          <button className="btn" onClick={() => setExportMenuOpen((v) => !v)}>
            Exporter ▾
          </button>
          {exportMenuOpen && (
            <div className="search-results" style={{ right: 0, left: "auto", width: 220 }}>
              <button onClick={() => { downloadGeneFile(docToGeneFile(doc), doc.meta.titre); setExportMenuOpen(false); }}>
                Fichier .gene
              </button>
              <button
                onClick={() => {
                  const gedcom = exportGedcom(docToGeneFile(doc));
                  const blob = new Blob([gedcom], { type: "text/plain" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `${doc.meta.titre}.ged`;
                  a.click();
                  URL.revokeObjectURL(url);
                  setExportMenuOpen(false);
                }}
              >
                GEDCOM (.ged)
              </button>
              <button onClick={handleExportSvg}>
                Image SVG
              </button>
              <button onClick={handleExportPng}>
                Image PNG
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="main-area">
        <Canvas
          layout={layout}
          doc={doc}
          selectedId={selectedPersonId}
          highlightedIds={highlightedIds}
          onSelect={setSelected}
          onOpenDetails={setSelected}
          onCreateRoot={handleCreateRoot}
          focusRequest={focusRequest}
          zoomToFitToken={zoomToFitToken}
          svgRef={svgRef}
          generationMode={generationMode}
          path={highlightedPath}
          forceRenderAll={exportingAll}
        />
        {selectedPersonId && (
          <SidePanel
            onClose={() => setSelected(null)}
            layout={layout}
            onShowPath={setHighlightedPath}
            onReveal={handleRevealNode}
          />
        )}
        {highlightedPath && (
          <div className="path-indicator">
            🔗 Chemin affiché ({highlightedPath.personIds.length} personnes)
            <button className="btn" onClick={() => setHighlightedPath(null)}>
              ✕ Masquer
            </button>
          </div>
        )}
      </div>

      {timelineOpen && (
        <Timeline doc={doc} onClose={() => setTimelineOpen(false)} onFocus={handleFocusPerson} />
      )}
      {statsOpen && (
        <StatsDashboard
          doc={doc}
          layout={layout}
          onClose={() => setStatsOpen(false)}
          onFocus={handleFocusPerson}
        />
      )}
      {settingsOpen && <Settings onClose={() => setSettingsOpen(false)} />}
      {mapOpen && (
        <MapView doc={doc} layout={layout} onClose={() => setMapOpen(false)} onFocus={handleFocusPerson} />
      )}
      {consistencyOpen && (
        <ConsistencyCheck doc={doc} onClose={() => setConsistencyOpen(false)} onFocus={handleFocusPerson} />
      )}
      {fanChartOpen && (
        <FanChartView
          doc={doc}
          initialFocalId={selectedPersonId}
          onClose={() => setFanChartOpen(false)}
          onFocus={handleFocusPerson}
        />
      )}
      {nameVariantsOpen && <NameVariantsPanel onClose={() => setNameVariantsOpen(false)} />}
      {familiesOpen && (
        <FamiliesPanel doc={doc} onClose={() => setFamiliesOpen(false)} onFocus={handleFocusPerson} />
      )}
      {pendingImport && (
        <DuplicateWarningDialog
          pairs={pendingImport.duplicates}
          onCancel={() => setPendingImport(null)}
          onContinue={() => {
            openProject(pendingImport.gene, newId("project"), pendingImport.fileName);
            setPendingImport(null);
          }}
        />
      )}

      {dragOverPage && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(58,90,156,0.15)",
            border: "3px dashed var(--accent)",
            zIndex: 100,
            pointerEvents: "none",
          }}
        />
      )}
    </div>
  );
}
