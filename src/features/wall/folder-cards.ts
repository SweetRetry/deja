// The cards a folder page shows for its subfolders, each with the pictures
// that peek out of it. Pure and alias-free so `node --test` runs it as is.
import type { Entry } from "../../lib/types.ts";

export type FolderCard = { rel: string; name: string; count: number; covers: Entry[] };

const COVERS = 2;

/** Best first: the user's rating, then the newest, so a folder shows what was kept last. */
const byPick = (a: Entry, b: Entry) => b.rating - a.rating || b.modified - a.modified;

/** The direct subfolders of `parent` among `folders`, in their listed order. */
export function folderCards(folders: string[], counts: Record<string, number>, entries: Entry[], parent: string): FolderCard[] {
  const prefix = parent ? `${parent}/` : "";
  const children = folders.filter((rel) => rel !== "" && rel.startsWith(prefix) && !rel.slice(prefix.length).includes("/"));
  const under = new Map(children.map((rel) => [rel, [] as Entry[]]));
  for (const entry of entries) {
    if (!entry.indexed || !entry.relPath.startsWith(prefix)) continue;
    const rest = entry.relPath.slice(prefix.length);
    const cut = rest.indexOf("/");
    if (cut > 0) under.get(prefix + rest.slice(0, cut))?.push(entry);
  }
  return children.map((rel) => ({
    rel,
    name: rel.slice(prefix.length),
    count: counts[rel] ?? 0,
    covers: (under.get(rel) ?? []).sort(byPick).slice(0, COVERS),
  }));
}
