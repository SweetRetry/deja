import { COLOR_PRESETS, emptyFilter, type Filter, type Kind } from "../../lib/types.ts";

export const UNFILED = "未归档";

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

export function clearNarrowing(filter: Filter): Filter {
  return { ...emptyFilter, folder: filter.folder, direct: filter.direct, tag: filter.tag };
}

export function isPlainFolder(query: string, filter: Filter): boolean {
  return query.trim() === "" && !isFiltering(filter) && filter.tag === "";
}

export function searchFilter(query: string, filter: Filter): Filter {
  return filter.direct && !isPlainFolder(query, filter) ? { ...filter, direct: false } : filter;
}

export function colorName(hex: string): string | null {
  return COLOR_PRESETS.find((preset) => preset.hex.toLowerCase() === hex.toLowerCase())?.label ?? null;
}
