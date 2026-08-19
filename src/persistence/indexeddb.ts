import { del, get, set, keys } from "idb-keyval";
import type { GeneFile } from "../types/model";

export interface RecentProject {
  id: string;
  titre: string;
  modifiéLe: string;
  gene: GeneFile;
}

const PREFIX = "gene-project:";

export async function saveProjectSnapshot(
  id: string,
  gene: GeneFile
): Promise<void> {
  const entry: RecentProject = {
    id,
    titre: gene.meta.titre,
    modifiéLe: gene.meta.modifiéLe,
    gene,
  };
  await set(PREFIX + id, entry);
}

export async function listRecentProjects(): Promise<RecentProject[]> {
  const allKeys = await keys();
  const projectKeys = allKeys.filter(
    (k): k is string => typeof k === "string" && k.startsWith(PREFIX)
  );
  const entries = (
    await Promise.all(projectKeys.map((k) => get<RecentProject>(k)))
  ).filter((v): v is RecentProject => !!v);
  return entries.sort((a, b) => b.modifiéLe.localeCompare(a.modifiéLe));
}

export async function loadProjectSnapshot(
  id: string
): Promise<RecentProject | undefined> {
  return get(PREFIX + id);
}

export async function deleteProjectSnapshot(id: string): Promise<void> {
  await del(PREFIX + id);
}
