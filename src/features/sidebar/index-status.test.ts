import assert from "node:assert/strict";
import { test } from "node:test";
import { indexStatus } from "./index-status.ts";

const settings = { semantic: true };
const base = {
  phase: "ready",
  progress: { indexed: 10, embedded: 10, total: 10, remaining: 0 },
  model: { key: "x7Qa", health: "ready" },
  settings,
} satisfies Parameters<typeof indexStatus>[0];

const embedding = { ...base, phase: "embedding", progress: { indexed: 10, embedded: 4, total: 10, remaining: 0 } } as const;

test("a settled folder reads as done, full, with its size", () => {
  assert.deepEqual(indexStatus(base), {
    tone: "success",
    label: "索引已完成",
    progress: 1,
    total: 10,
    hint: null,
    askKey: false,
    pausable: true,
    paused: false,
  });
});

test("previews and vectors fill one bar when semantic search is on", () => {
  const status = indexStatus({ ...base, phase: "deriving", progress: { indexed: 3, embedded: 0, total: 10, remaining: 7 } });
  assert.equal(status?.label, "生成预览");
  assert.equal(status?.progress, 0.15);
  assert.equal(indexStatus(embedding)?.progress, 0.7);
  assert.equal(indexStatus(embedding)?.label, "建立语义索引");
});

test("with semantic search off, previews alone fill the bar", () => {
  // The backend counts every file as embedded when no vector is owed.
  const status = indexStatus({
    ...base,
    phase: "deriving",
    settings: { semantic: false },
    progress: { indexed: 3, embedded: 10, total: 10, remaining: 7 },
  });
  assert.equal(status?.progress, 0.3);
});

test("an empty folder is done, not divided by zero", () => {
  assert.equal(indexStatus({ ...base, progress: { indexed: 0, embedded: 0, total: 0, remaining: 0 } })?.progress, 1);
});

test("no key stops semantic indexing where it was and asks for one", () => {
  const status = indexStatus({ ...embedding, model: { key: null, health: "unknown" } });
  assert.equal(status?.label, "等待 API key");
  assert.equal(status?.tone, "warning");
  assert.equal(status?.progress, 0.7);
  assert.equal(status?.askKey, true);
});

test("a refused key asks for another; a spent quota only waits", () => {
  const refused = indexStatus({ ...embedding, model: { key: "x7Qa", health: "badKey" } });
  assert.equal(refused?.label, "语义索引已暂停");
  assert.equal(refused?.hint, "Gemini 不接受这个 API key，请换一个。");
  assert.equal(refused?.askKey, true);
  const spent = indexStatus({ ...embedding, model: { key: "x7Qa", health: "quota" } });
  assert.equal(spent?.hint, "Gemini 免费额度暂时用完，稍后自动继续。");
  assert.equal(spent?.askKey, false);
});

test("a pause is a warning that keeps the bar where it stopped", () => {
  const status = indexStatus({ ...embedding, phase: "paused" });
  assert.equal(status?.label, "索引已暂停");
  assert.equal(status?.tone, "warning");
  assert.equal(status?.paused, true);
  assert.equal(status?.progress, 0.7);
});

test("nothing to ask when semantic search is off or the key is still loading", () => {
  const noKey = { key: null, health: "unknown" } as const;
  assert.equal(indexStatus({ ...base, model: noKey, settings: { semantic: false } })?.askKey, false);
  assert.equal(indexStatus({ ...base, model: noKey, settings: null })?.hint, null);
  assert.equal(indexStatus({ ...base, model: { key: undefined, health: "unknown" } })?.hint, null);
});

test("opening has no bar and no pause, and idle shows nothing", () => {
  const opening = indexStatus({ ...base, phase: "opening" });
  assert.equal(opening?.pausable, false);
  assert.equal(opening?.progress, null);
  assert.equal(indexStatus({ ...base, phase: "idle" }), null);
  assert.equal(indexStatus({ ...base, phase: "failed" }), null);
});

test("waiting for a scope has nothing to pause, measure or ask", () => {
  const status = indexStatus({
    ...base,
    phase: "scoping",
    model: { key: null, health: "unknown" },
    progress: { indexed: 0, embedded: 0, total: 10, remaining: 10 },
  });
  assert.deepEqual(status, {
    tone: "muted",
    label: "等待选择索引范围",
    progress: null,
    total: 10,
    hint: null,
    askKey: false,
    pausable: false,
    paused: false,
  });
});
