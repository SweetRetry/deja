import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyFilter } from "../../lib/types.ts";
import { emptyState, type EmptyInput } from "./empty-state.ts";

const base: EmptyInput = { query: "", filter: emptyFilter };

test("an empty folder offers nothing to clear", () => {
  assert.deepEqual(emptyState(base), { title: "此文件夹中没有图片或视频", action: null });
});

test("a search with no hits names the query", () => {
  assert.deepEqual(emptyState({ ...base, query: " x " }), { title: "没有匹配「x」的素材", action: "clear-search" });
});

test("a search under filters clears both", () => {
  const filter = { ...emptyFilter, kinds: ["video" as const] };
  assert.deepEqual(emptyState({ ...base, query: "x", filter }), { title: "没有匹配的素材", action: "clear-both" });
});

test("a kind filter names the kind", () => {
  const filter = { ...emptyFilter, kinds: ["video" as const] };
  assert.deepEqual(emptyState({ ...base, filter }), { title: "此文件夹中没有视频", action: "clear-filters" });
  assert.equal(emptyState({ ...base, filter: { ...emptyFilter, kinds: ["image" as const] } }).title, "此文件夹中没有图片");
});

test("a color filter alone names the color", () => {
  const filter = { ...emptyFilter, color: "#d33b36" };
  assert.deepEqual(emptyState({ ...base, filter }), { title: "没有以红色为主色的素材", action: "clear-filters" });
  assert.equal(emptyState({ ...base, filter: { ...emptyFilter, color: "#123456" } }).title, "没有以所选颜色为主色的素材");
});

test("mixed filters get the generic wording; folder and tag scope do not count", () => {
  const mixed = { ...emptyFilter, kinds: ["video" as const], minRating: 4 };
  assert.deepEqual(emptyState({ ...base, filter: mixed }), { title: "没有符合筛选条件的素材", action: "clear-filters" });
  const scoped = { ...emptyFilter, folder: "a", tag: "t" };
  assert.equal(emptyState({ ...base, filter: scoped }).action, null);
});

test("an empty duplicates view leads back through its own bar", () => {
  assert.deepEqual(emptyState({ ...base, query: "x", lens: "duplicates" }), { title: "没有重复的素材", action: null });
});
