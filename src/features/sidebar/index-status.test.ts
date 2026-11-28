import assert from "node:assert/strict";
import { test } from "node:test";
import { indexStatus } from "./index-status.ts";

const settings = { semantic: true, mcp: false };
const base = {
  phase: "ready",
  progress: { indexed: 10, embedded: 10, total: 10, remaining: 0 },
  model: { key: "x7Qa", health: "ready" },
  settings,
} satisfies Parameters<typeof indexStatus>[0];

const embedding = { ...base, phase: "embedding", progress: { indexed: 10, embedded: 4, total: 10, remaining: 0 } } as const;

test("a settled folder reads as done", () => {
  assert.deepEqual(indexStatus(base), {
    tone: "success",
    label: "索引已完成",
    notice: null,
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

test("no key stops semantic indexing and points to the settings", () => {
  const status = indexStatus({ ...embedding, model: { key: null, health: "unknown" } });
  assert.equal(status?.label, "等待 API key");
  assert.equal(status?.tone, "warning");
  assert.equal(status?.count, undefined);
  assert.equal(status?.notice?.settings, true);
});

test("a refused key needs the settings; a spent quota only waits", () => {
  const refused = indexStatus({ ...embedding, model: { key: "x7Qa", health: "badKey" } });
  assert.equal(refused?.label, "语义索引已暂停");
  assert.deepEqual(refused?.notice, { text: "Gemini 不接受这个 API key，请在设置中换一个。", settings: true });
  const spent = indexStatus({ ...embedding, model: { key: "x7Qa", health: "quota" } });
  assert.deepEqual(spent?.notice, { text: "Gemini 免费额度暂时用完，稍后自动继续。", settings: false });
});

test("paused is a warning with no count", () => {
  const status = indexStatus({ ...base, phase: "paused" });
  assert.equal(status?.label, "索引已暂停");
  assert.equal(status?.tone, "warning");
  assert.equal(status?.paused, true);
});

test("no gemini notice when semantic search is off or the key is still loading", () => {
  const noKey = { key: null, health: "unknown" } as const;
  assert.equal(indexStatus({ ...base, model: noKey, settings: { semantic: false, mcp: false } })?.notice, null);
  assert.equal(indexStatus({ ...base, model: noKey, settings: null })?.notice, null);
  assert.equal(indexStatus({ ...base, model: { key: undefined, health: "unknown" } })?.notice, null);
});

test("opening disables the pause button and idle shows nothing", () => {
  assert.equal(indexStatus({ ...base, phase: "opening" })?.pausable, false);
  assert.equal(indexStatus({ ...base, phase: "idle" }), null);
  assert.equal(indexStatus({ ...base, phase: "failed" }), null);
});

test("waiting for a scope has nothing to pause and no gemini notice", () => {
  const status = indexStatus({
    ...base,
    phase: "scoping",
    model: { key: null, health: "unknown" },
    progress: { indexed: 0, embedded: 0, total: 10, remaining: 10 },
  });
  assert.deepEqual(status, { tone: "muted", label: "等待选择索引范围", notice: null, pausable: false, paused: false });
});
