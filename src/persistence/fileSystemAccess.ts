import type { GeneFile } from "../types/model";
import { downloadGeneFile, parseGeneFile, serializeGeneFile } from "./gene";

type FileSystemFileHandleLike = any;

let currentHandle: FileSystemFileHandleLike | null = null;

export function hasFileSystemAccess(): boolean {
  return typeof window !== "undefined" && "showOpenFilePicker" in window;
}

export function getCurrentFileHandle(): FileSystemFileHandleLike | null {
  return currentHandle;
}

export function setCurrentFileHandle(handle: FileSystemFileHandleLike | null) {
  currentHandle = handle;
}

export async function openGeneFileWithPicker(): Promise<{
  gene: GeneFile;
  name: string;
} | null> {
  if (!hasFileSystemAccess()) return null;
  try {
    const [handle] = await (window as any).showOpenFilePicker({
      types: [
        {
          description: "Arbre généalogique",
          accept: { "application/json": [".gene", ".json"] },
        },
      ],
    });
    const file = await handle.getFile();
    const text = await file.text();
    currentHandle = handle;
    return { gene: parseGeneFile(text), name: file.name };
  } catch (err) {
    if ((err as DOMException)?.name === "AbortError") return null;
    throw err;
  }
}

/**
 * Enregistre dans le fichier d'origine (Ctrl+S) via File System Access API
 * si disponible et qu'un handle est connu ; sinon, repli sur le
 * téléchargement classique.
 */
export async function saveGeneFile(
  gene: GeneFile,
  fallbackName: string
): Promise<"handle" | "download" | "picker"> {
  if (currentHandle) {
    try {
      const writable = await (currentHandle as any).createWritable();
      await writable.write(serializeGeneFile(gene));
      await writable.close();
      return "handle";
    } catch {
      // le handle a pu devenir invalide (fichier déplacé/permission) ->
      // on retente via le sélecteur ou le téléchargement.
      currentHandle = null;
    }
  }
  if (hasFileSystemAccess()) {
    try {
      const handle = await (window as any).showSaveFilePicker({
        suggestedName: fallbackName.endsWith(".gene")
          ? fallbackName
          : `${fallbackName}.gene`,
        types: [
          {
            description: "Arbre généalogique",
            accept: { "application/json": [".gene"] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(serializeGeneFile(gene));
      await writable.close();
      currentHandle = handle;
      return "picker";
    } catch (err) {
      if ((err as DOMException)?.name === "AbortError") return "download";
      // repli
    }
  }
  downloadGeneFile(gene, fallbackName);
  return "download";
}
