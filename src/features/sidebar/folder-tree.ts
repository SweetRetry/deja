export const INDENT = 16;
export const GUTTER = 16;

export type FolderRow = {
  rel: string;
  name: string;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
};

export function folderRows(folders: string[], toggled: Record<string, boolean>): FolderRow[] {
  const isOpen = (rel: string) => toggled[rel] ?? !rel.includes("/");
  const parents = new Set<string>();
  for (const rel of folders) {
    const cut = rel.lastIndexOf("/");
    if (cut > 0) parents.add(rel.slice(0, cut));
  }

  return folders
    .filter((rel) => rel !== "")
    .flatMap((rel) => {
      const parts = rel.split("/");
      const hidden = parts.slice(0, -1).some((_, i) => !isOpen(parts.slice(0, i + 1).join("/")));
      if (hidden) return [];
      return [
        {
          rel,
          name: parts[parts.length - 1] ?? rel,
          depth: parts.length - 1,
          hasChildren: parents.has(rel),
          expanded: isOpen(rel),
        },
      ];
    });
}

export function gutter(rows: FolderRow[]): number {
  return rows.some((row) => row.hasChildren) ? GUTTER : 0;
}

export function visibleFolders(
  folders: string[],
  counts: Record<string, number>,
  showEmpty: boolean,
  active: string | null,
): string[] {
  if (showEmpty) return folders;
  const kept = active === null ? "" : `${active}/`;
  return folders.filter((rel) => (counts[rel] ?? 0) > 0 || kept.startsWith(`${rel}/`));
}

export function openAncestors(toggled: Record<string, boolean>, folder: string): Record<string, boolean> {
  const parts = folder.split("/");
  const ancestors = parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join("/"));
  if (ancestors.every((rel) => toggled[rel] === true)) return toggled;
  return { ...toggled, ...Object.fromEntries(ancestors.map((rel) => [rel, true])) };
}

export type MoveTarget = { rel: string; name: string; depth: number };

export function moveTargets(folders: string[], rootName: string): MoveTarget[] {
  const open = Object.fromEntries(folders.map((rel) => [rel, true]));
  return [{ rel: "", name: rootName, depth: 0 }, ...folderRows(folders, open).map(({ rel, name, depth }) => ({ rel, name, depth: depth + 1 }))];
}
