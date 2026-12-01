// Why an open folder's wall has nothing to show, and the one verb that brings
// results back. With no folder open the welcome table stands in instead.
// Pure so the wording can be asserted without rendering.
import type { Filter } from "../../lib/types.ts";
import { colorName, narrowing } from "./filter.ts";

export type EmptyAction = "clear-search" | "clear-filters" | "clear-both";

export type EmptyState = { title: string; action: EmptyAction | null };

export type EmptyInput = {
  query: string;
  filter: Filter;
  /** The lens the wall shows instead of the search, if any. Its bar already
   *  leads back, so its empty state offers no verb of its own. */
  lens?: "similar" | "duplicates" | null;
};

export function emptyState({ query, filter, lens }: EmptyInput): EmptyState {
  if (lens === "duplicates") return { title: "没有重复的素材", action: null };
  if (lens === "similar") return { title: "没有相似的素材", action: null };
  const text = query.trim();
  const { kind, rating, color, width } = narrowing(filter);
  const others = rating > 0 || width > 0;
  const filtering = kind !== "" || others || color !== "";

  if (text && filtering) return { title: "没有匹配的素材", action: "clear-both" };
  if (text) return { title: `没有匹配「${text}」的素材`, action: "clear-search" };
  if (color && !kind && !others) {
    const name = colorName(color);
    return { title: `没有以${name ? `${name}色` : "所选颜色"}为主色的素材`, action: "clear-filters" };
  }
  if (kind && !others && !color) {
    return { title: `此文件夹中没有${kind === "video" ? "视频" : "图片"}`, action: "clear-filters" };
  }
  if (filtering) return { title: "没有符合筛选条件的素材", action: "clear-filters" };
  if (filter.direct && filter.folder === "") return { title: "没有未归档的素材", action: null };
  return { title: "此文件夹中没有图片或视频", action: null };
}
