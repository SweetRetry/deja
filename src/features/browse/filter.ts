// One place that knows what "filtering" means, so the toolbar chips, the reset
// button, the empty state and locate all agree.
import { COLOR_PRESETS, emptyFilter, type Filter, type Kind } from "../../lib/types.ts";

/** The files at the vault's root, which sit in no folder; the root page names them so. */
export const UNFILED = "未归档";

/** Filters the user narrows with; the folder and tag scope the view instead. */
export function narrowing(filter: Filter) {
  const kind: Kind | "" = filter.kinds[0] ?? "";
  return {
    kind,
    rating: filter.minRating,
    color: filter.color,
    width: filter.minWidth,
  };
}

export function isFiltering(filter: Filter): boolean {
  const { kind, rating, color, width } = narrowing(filter);
  return kind !== "" || rating > 0 || color !== "" || width > 0;
}

/** Drops every narrowing filter and keeps where the view is scoped. */
export function clearNarrowing(filter: Filter): Filter {
  return { ...emptyFilter, folder: filter.folder, direct: filter.direct, tag: filter.tag };
}

/** No query and nothing narrowing: the wall is a folder as it is on disk. */
export function isPlainFolder(query: string, filter: Filter): boolean {
  return query.trim() === "" && !isFiltering(filter) && filter.tag === "";
}

/** What to ask the index for. A folder page lists its own files; a search or a
 *  narrowing filter on it reaches into the subfolders too, since the cards that
 *  stand for them are hidden while it runs. */
export function searchFilter(query: string, filter: Filter): Filter {
  return filter.direct && !isPlainFolder(query, filter) ? { ...filter, direct: false } : filter;
}

export function colorName(hex: string): string | null {
  return COLOR_PRESETS.find((preset) => preset.hex.toLowerCase() === hex.toLowerCase())?.label ?? null;
}
