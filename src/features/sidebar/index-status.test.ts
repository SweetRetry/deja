import assert from "node:assert/strict";
import { test } from "node:test";
import { indexStatus } from "./index-status.ts";

const settings = { semantic: true, mcp: false };
const base = {
  phase: "ready",
  pausedFrom: null,
  progress: { indexed: 10, embedded: 10, total: 10, remaining: 0 },
  model: { key: "x7Qa", health: "ready" },
  settings,
} satisfies Parameters<typeof indexStatus>[0];

const embedding = { ...base, phase: "embedding", progress: { indexed: 10, embedded: 4, total: 10, remaining: 0 } } as const;

test("a settled folder reads as done", () => {
  assert.deepEqual(indexStatus(base), {
    tone: "success",
    label: "索引已完成",
    hint: null,
    askKey: false,
    pausable: true,
    paused: false,
  });
});

test("preview generation counts indexed files", () => {
  const status = indexStatus({
    ...base,
    phase: "deriving",
    progress: { indexed: 3, embedded: 0, total: 10, remaining: 7 },
  });
  assert.equal(status?.label, "生成预览");
  assert.deepEqual(status?.count, { done: 3, total: 10 });
  assert.equal(status?.tone, "muted");
});

test("semantic indexing counts embedded files while gemini answers", () => {
  const status = indexStatus(embedding);
  assert.equal(status?.label, "建立语义索引");
  assert.deepEqual(status?.count, { done: 4, total: 10 });
  assert.equal(indexStatus({ ...embedding, model: { key: "x7Qa", health: "unknown" } })?.label, "建立语义索引");
});

test("no key stops semantic indexing and asks for one", () => {
  const status = indexStatus({ ...embedding, model: { key: null, health: "unknown" } });
  assert.equal(status?.label, "等待 API key");
  assert.equal(status?.tone, "warning");
  assert.deepEqual(status?.count, { done: 4, total: 10 });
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

test("a pause keeps the bar of the stage it stopped", () => {
  const status = indexStatus({ ...embedding, phase: "paused", pausedFrom: "embedding" });
  assert.equal(status?.label, "索引已暂停");
  assert.equal(status?.tone, "warning");
  assert.equal(status?.paused, true);
  assert.deepEqual(status?.count, { done: 4, total: 10 });
  assert.equal(indexStatus({ ...base, phase: "paused", pausedFrom: "deriving" })?.count, undefined);
});

test("nothing to ask when semantic search is off or the key is still loading", () => {
  const noKey = { key: null, health: "unknown" } as const;
  assert.equal(indexStatus({ ...base, model: noKey, settings: { semantic: false, mcp: false } })?.askKey, false);
  assert.equal(indexStatus({ ...base, model: noKey, settings: null })?.hint, null);
  assert.equal(indexStatus({ ...base, model: { key: undefined, health: "unknown" } })?.hint, null);
});

test("opening disables the pause button and idle shows nothing", () => {
  assert.equal(indexStatus({ ...base, phase: "opening" })?.pausable, false);
  assert.equal(indexStatus({ ...base, phase: "idle" }), null);
  assert.equal(indexStatus({ ...base, phase: "failed" }), null);
});

test("waiting for a scope has nothing to pause and asks nothing", () => {
  const status = indexStatus({
    ...base,
    phase: "scoping",
    model: { key: null, health: "unknown" },
    progress: { indexed: 0, embedded: 0, total: 10, remaining: 10 },
  });
  assert.deepEqual(status, { tone: "muted", label: "等待选择索引范围", hint: null, askKey: false, pausable: false, paused: false });
});
