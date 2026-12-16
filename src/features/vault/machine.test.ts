import assert from "node:assert/strict";
import test from "node:test";
import type { Entry, Scope, VaultView } from "../../lib/types.ts";
import type { Progress, SessionEvent } from "./events.ts";
import { initialVault, reduceVault, shouldIndex, type VaultState } from "./machine.ts";

const run = (events: SessionEvent[], start: VaultState = initialVault): VaultState =>
  events.reduce((vault, event) => reduceVault(vault, event), start);

function entry(relPath: string, extra: Partial<Entry> = {}): Entry {
  return {
    relPath,
    name: relPath.split("/").pop() ?? relPath,
    ext: "jpg",
    kind: "image",
    sizeBytes: 1,
    modified: 0,
    width: 10,
    height: 10,
    colors: [],
    thumbPath: null,
    indexed: false,
    embedded: false,
    tags: [],
    rating: 0,
    note: "",
    source: null,
    ...extra,
  };
}

const chosen: Scope = { chosen: true, excluded: [], tree: [] };

function view(entries: Entry[], indexed = 0, embedded = 0, scope = chosen, remaining = entries.length - indexed): VaultView {
  return { root: "/v", folders: [], scope, entries, indexed, embedded, total: entries.length, remaining };
}

const four = [entry("a.jpg"), entry("b.jpg"), entry("p/c.jpg"), entry("p/q/d.jpg")];
const opened: SessionEvent = { type: "OPENED", view: view(four) };
const slice = (progress: Partial<Progress>, changed = true): SessionEvent => ({
  type: "SLICE",
  progress: { indexed: 0, embedded: 0, total: 4, remaining: 4, ...progress },
  changed,
});
const embedding = run([{ type: "OPEN", path: "/v" }, opened, slice({ indexed: 4, remaining: 0 })]);
const ready = run([slice({ indexed: 4, embedded: 4, remaining: 0 })], embedding);

test("opening leads to deriving, not straight to ready", () => {
  const vault = run([{ type: "OPEN", path: "/v" }, opened]);
  assert.equal(vault.phase, "deriving");
  assert.equal(shouldIndex(vault), true);
});

test("an open whose cache is stale still derives", () => {
  const stale = view(four, 4, 4, chosen, 4);
  const vault = run([{ type: "OPEN", path: "/v" }, { type: "OPENED", view: stale }]);
  assert.equal(vault.phase, "deriving");
});

test("an open counts files under every folder once", () => {
  const vault = run([{ type: "OPEN", path: "/v" }, opened]);
  assert.deepEqual(vault.library?.counts, { "": 4, p: 2, "p/q": 1 });
});

test("slices move deriving to embedding to ready", () => {
  assert.equal(embedding.phase, "embedding");
  assert.equal(ready.phase, "ready");
  assert.equal(shouldIndex(ready), false);
});

test("only a slice that changed something bumps the revision", () => {
  const quiet = reduceVault(embedding, slice({ indexed: 4, remaining: 0 }, false));
  assert.equal(quiet.revision, embedding.revision);
  const busy = reduceVault(embedding, slice({ indexed: 4, embedded: 1, remaining: 0 }, true));
  assert.equal(busy.revision, embedding.revision + 1);
});

test("pause remembers the phase it came from and resume returns there", () => {
  const paused = reduceVault(embedding, { type: "PAUSE" });
  assert.equal(paused.phase, "paused");
  assert.equal(paused.pausedFrom, "embedding");
  assert.equal(shouldIndex(paused), false);
  assert.equal(reduceVault(paused, { type: "RESUME" }).phase, "embedding");
});

test("a settled folder can be paused so new files wait", () => {
  const paused = reduceVault(ready, { type: "PAUSE" });
  assert.equal(paused.phase, "paused", "ready is a legal phase to pause from");
  assert.equal(reduceVault(paused, { type: "RESUME" }).phase, "deriving");
});

test("a slice during pause changes nothing", () => {
  const paused = run([{ type: "OPEN", path: "/v" }, opened, { type: "PAUSE" }]);
  assert.equal(reduceVault(paused, slice({ indexed: 99, embedded: 99, remaining: 0 })), paused);
});

test("a slice before the folder is open is dropped", () => {
  assert.equal(reduceVault(initialVault, slice({ indexed: 9 })), initialVault);
});

test("a late open result cannot land after close", () => {
  const late = run([{ type: "OPEN", path: "/v" }, { type: "CLOSE" }, opened]);
  assert.equal(late.phase, "idle", "stale scan is ignored");
  assert.equal(late.library, null);
});

test("gemini turning ready re-arms the search in any phase, including paused", () => {
  const paused = run([{ type: "OPEN", path: "/v" }, opened, { type: "PAUSE" }, { type: "MODEL_LOADED", status: { key: "x7Qa", failure: null } }]);
  assert.deepEqual(paused.model, { key: "x7Qa", health: "unknown" }, "a stored key is not yet a working one");
  const working = reduceVault(paused, { type: "MODEL_READY" });
  assert.deepEqual(working.model, { key: "x7Qa", health: "ready" });
  assert.equal(working.modelEpoch, 1);
  assert.equal(working.phase, "paused", "gemini answering does not resume indexing");
  assert.equal(reduceVault(working, { type: "MODEL_READY" }).modelEpoch, 1, "the epoch bumps once");
});

test("a spent quota, then vectors again, replays the search once more", () => {
  const working = run([{ type: "MODEL_LOADED", status: { key: "x7Qa", failure: null } }, { type: "MODEL_READY" }], ready);
  const spent = reduceVault(working, { type: "MODEL_FAILED", failure: "quota" });
  assert.deepEqual(spent.model, { key: "x7Qa", health: "quota" });
  assert.equal(reduceVault(spent, { type: "MODEL_READY" }).modelEpoch, working.modelEpoch + 1);
});

test("a key that gemini refuses stays refused; a forgotten key is unknown", () => {
  const refused = reduceVault(ready, { type: "KEY_SET", status: { key: "bad1", failure: "badKey" } });
  assert.deepEqual(refused.model, { key: "bad1", health: "badKey" });
  assert.equal(refused.modelEpoch, ready.modelEpoch);
  const taken = reduceVault(refused, { type: "KEY_SET", status: { key: "good", failure: null } });
  assert.deepEqual(taken.model, { key: "good", health: "ready" });
  assert.equal(taken.modelEpoch, ready.modelEpoch + 1);
  assert.deepEqual(reduceVault(taken, { type: "KEY_SET", status: { key: null, failure: null } }).model, { key: null, health: "unknown" });
});

test("close clears the folder but keeps gemini's state and the settings", () => {
  const settings = { semantic: true };
  const closed = run(
    [{ type: "SETTINGS", settings }, { type: "KEY_SET", status: { key: "x7Qa", failure: null } }, { type: "CLOSE" }],
    ready,
  );
  assert.equal(closed.phase, "idle");
  assert.equal(closed.library, null);
  assert.equal(closed.progress.total, 0);
  assert.deepEqual(closed.model, { key: "x7Qa", health: "ready" });
  assert.deepEqual(closed.settings, settings);
});

test("a rescan after ready reopens the work when new files appear", () => {
  const more = view([...four, entry("e.jpg")], 4, 4);
  const withNewFile = reduceVault(ready, { type: "RESCANNED", view: more });
  assert.equal(withNewFile.phase, "deriving", "a new file puts the machine back to work");
  assert.equal(withNewFile.progress.total, 5);
  assert.equal(withNewFile.revision, ready.revision + 1);
});

test("a rescan keeps the pause", () => {
  const paused = reduceVault(ready, { type: "PAUSE" });
  assert.equal(reduceVault(paused, { type: "RESCANNED", view: view(four, 4, 4) }).phase, "paused");
});

test("a failed open cannot be resumed into indexing", () => {
  const failed = run([{ type: "OPEN", path: "/nope" }, { type: "OPEN_FAILED", error: "not a folder" }]);
  assert.equal(failed.phase, "failed");
  assert.equal(failed.error, "not a folder");
  assert.equal(shouldIndex(failed), false);
  assert.equal(reduceVault(failed, { type: "RESUME" }).phase, "failed");
  assert.equal(reduceVault(failed, { type: "OPEN", path: "/v" }).phase, "opening", "opening again is allowed");
});

const meta = (rating: number) => ({ tags: [], rating, note: "", source: null });

test("an edit shows at once and the saved entry replaces it", () => {
  const edited = reduceVault(ready, { type: "META_EDITED", relPath: "a.jpg", meta: meta(4) });
  assert.equal(edited.library?.byPath["a.jpg"]?.rating, 4);
  const saved = reduceVault(edited, { type: "META_SAVED", entry: entry("a.jpg", { rating: 4, note: "disk" }) });
  assert.equal(saved.library?.byPath["a.jpg"]?.note, "disk");
  assert.deepEqual(saved.saving, {});
});

test("a failed edit returns to what was on disk", () => {
  const edited = reduceVault(ready, { type: "META_EDITED", relPath: "a.jpg", meta: meta(4) });
  const failed = reduceVault(edited, { type: "META_FAILED", relPath: "a.jpg" });
  assert.equal(failed.library?.byPath["a.jpg"]?.rating, 0);
  assert.deepEqual(failed.saving, {});
});

test("with two edits in flight, only the last answer settles the entry", () => {
  const twice = run(
    [
      { type: "META_EDITED", relPath: "a.jpg", meta: meta(2) },
      { type: "META_EDITED", relPath: "a.jpg", meta: meta(5) },
      { type: "META_FAILED", relPath: "a.jpg" },
    ],
    ready,
  );
  assert.equal(twice.library?.byPath["a.jpg"]?.rating, 5, "the first failure does not undo the second edit");
  const settled = reduceVault(twice, { type: "META_SAVED", entry: entry("a.jpg", { rating: 5 }) });
  assert.deepEqual(settled.saving, {});
});

test("a rescan while an edit is in flight keeps the edit", () => {
  const edited = reduceVault(ready, { type: "META_EDITED", relPath: "a.jpg", meta: meta(3) });
  const rescanned = reduceVault(edited, { type: "RESCANNED", view: view(four, 4, 4) });
  assert.equal(rescanned.library?.byPath["a.jpg"]?.rating, 3);
});

const unscoped = view(four, 0, 0, { chosen: false, excluded: [], tree: [{ path: "", files: 4 }] });
const asking = run([{ type: "OPEN", path: "/v" }, { type: "OPENED", view: unscoped }]);

test("a folder opened for the first time waits for its scope before indexing", () => {
  assert.equal(asking.phase, "scoping");
  assert.equal(shouldIndex(asking), false);
  assert.equal(reduceVault(asking, slice({ indexed: 4, remaining: 0 })), asking, "no slice runs while asking");
  assert.equal(reduceVault(asking, { type: "PAUSE" }), asking, "there is nothing to pause");
});

test("a rescan while asking keeps asking, and the answer starts the work", () => {
  assert.equal(reduceVault(asking, { type: "RESCANNED", view: unscoped }).phase, "scoping");
  const scoped = reduceVault(asking, { type: "SCOPED", view: view(four.slice(0, 2)) });
  assert.equal(scoped.phase, "deriving");
  assert.equal(scoped.progress.total, 2);
  assert.equal(scoped.library?.scope.chosen, true);
});

test("narrowing the scope later keeps a pause", () => {
  const paused = reduceVault(ready, { type: "PAUSE" });
  assert.equal(reduceVault(paused, { type: "SCOPED", view: view(four.slice(0, 1), 1, 1) }).phase, "paused");
});

const paths = (vault: VaultState) => Object.keys(vault.library?.byPath ?? {}).sort();

test("a rescan forgets a file that left the disk, so its tags are no longer counted", () => {
  const tagged = run([
    { type: "OPEN", path: "/v" },
    { type: "OPENED", view: view([entry("a.jpg", { tags: ["x"] }), entry("b.jpg")]) },
  ]);
  const rescanned = reduceVault(tagged, { type: "RESCANNED", view: view([entry("b.jpg")]) });
  assert.deepEqual(paths(rescanned), ["b.jpg"]);
  assert.equal(rescanned.library?.counts[""], 1);
});

test("excluding a folder from the scope drops its files from the library", () => {
  const scoped = reduceVault(ready, { type: "SCOPED", view: view(four.slice(0, 2), 2, 2) });
  assert.deepEqual(paths(scoped), ["a.jpg", "b.jpg"]);
});

test("a rescan still keeps an edit in flight on a file that stays", () => {
  const edited = reduceVault(ready, { type: "META_EDITED", relPath: "a.jpg", meta: meta(3) });
  const rescanned = reduceVault(edited, { type: "RESCANNED", view: view(four.slice(0, 2), 2, 2) });
  assert.equal(rescanned.library?.byPath["a.jpg"]?.rating, 3);
  assert.deepEqual(paths(rescanned), ["a.jpg", "b.jpg"]);
});

test("a search answer adds fresh entries without dropping the files it did not list", () => {
  const answered = reduceVault(ready, {
    type: "RESULTS",
    request: 0,
    response: { entries: [entry("a.jpg", { rating: 2 })], scores: {}, colorCounts: [], semantic: false, modelError: null, tookMs: 0 },
  });
  assert.equal(answered.library?.byPath["a.jpg"]?.rating, 2);
  assert.deepEqual(paths(answered), ["a.jpg", "b.jpg", "p/c.jpg", "p/q/d.jpg"]);
});

test("a late save failure or success never resurrects a file removed by rescan", () => {
  const edited = reduceVault(ready, { type: "META_EDITED", relPath: "a.jpg", meta: meta(4) });
  const rescanned = reduceVault(edited, { type: "RESCANNED", view: view(four.slice(1), 3, 3) });
  assert.deepEqual(rescanned.saving, {});
  const failed = reduceVault(rescanned, { type: "META_FAILED", relPath: "a.jpg" });
  const saved = reduceVault(rescanned, { type: "META_SAVED", entry: entry("a.jpg", { rating: 4 }) });
  assert.equal("a.jpg" in (failed.library?.byPath ?? {}), false);
  assert.equal("a.jpg" in (saved.library?.byPath ?? {}), false);
});

test("a failed second edit reverts to the first committed save, not the stale original", () => {
  const after = run(
    [
      { type: "META_EDITED", relPath: "a.jpg", meta: meta(2) },
      { type: "META_EDITED", relPath: "a.jpg", meta: meta(5) },
      { type: "META_SAVED", entry: entry("a.jpg", { rating: 2, note: "committed" }) },
      { type: "META_FAILED", relPath: "a.jpg" },
    ],
    ready,
  );
  assert.equal(after.library?.byPath["a.jpg"]?.rating, 2);
  assert.equal(after.library?.byPath["a.jpg"]?.note, "committed");
  assert.deepEqual(after.saving, {});
});

test("a failed edit preserves fresher non-meta fields landed during rescan", () => {
  const after = run(
    [
      { type: "META_EDITED", relPath: "a.jpg", meta: meta(4) },
      {
        type: "RESCANNED",
        view: view([entry("a.jpg", { indexed: true, thumbPath: "/t/a.webp" }), ...four.slice(1)], 4, 4),
      },
      { type: "META_FAILED", relPath: "a.jpg" },
    ],
    ready,
  );
  assert.equal(after.library?.byPath["a.jpg"]?.rating, 0);
  assert.equal(after.library?.byPath["a.jpg"]?.indexed, true);
  assert.equal(after.library?.byPath["a.jpg"]?.thumbPath, "/t/a.webp");
});

test("property: randomized interleaving of edits, failures, rescans, and lifecycle keeps vault invariants", () => {
  let seed = 0x5eed1234;
  const nextInt = (max: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % max;
  };

  const pool = ["a.jpg", "b.jpg", "p/c.jpg", "p/q/d.jpg", "new/e.jpg"];

  function assertInvariants(state: VaultState) {
    if (state.phase === "paused") {
      assert.ok(state.pausedFrom === "deriving" || state.pausedFrom === "embedding");
    } else {
      assert.equal(state.pausedFrom, null);
    }

    if (!state.library) {
      assert.deepEqual(state.saving, {});
      return;
    }

    const keys = Object.keys(state.library.byPath);
    assert.equal(state.library.counts[""], keys.length);
    for (const [relPath, saving] of Object.entries(state.saving)) {
      assert.equal(relPath in state.library.byPath, true);
      assert.ok(saving.count >= 1);
    }
    const expectedCounts: Record<string, number> = { "": keys.length };
    for (const relPath of keys) {
      const parts = relPath.split("/");
      for (let i = 1; i < parts.length; i += 1) {
        const folder = parts.slice(0, i).join("/");
        expectedCounts[folder] = (expectedCounts[folder] ?? 0) + 1;
      }
    }
    assert.deepEqual(state.library.counts, expectedCounts);
  }

  for (let trial = 0; trial < 40; trial += 1) {
    let state: VaultState = initialVault;
    for (let step = 0; step < 50; step += 1) {
      const pick = nextInt(11);
      const subset = pool.filter(() => nextInt(2) === 0).map((p) => entry(p, { rating: nextInt(6) }));
      const target = pool[nextInt(pool.length)] ?? "a.jpg";
      let event: SessionEvent;
      switch (pick) {
        case 0:
          event = { type: "OPEN", path: "/v" };
          break;
        case 1:
          event = { type: "OPENED", view: view(subset, nextInt(subset.length + 1), 0, nextInt(3) === 0 ? unscoped.scope : chosen) };
          break;
        case 2:
          event = { type: "OPEN_FAILED", error: "io" };
          break;
        case 3:
          event = { type: "RESCANNED", view: view(subset, subset.length, subset.length) };
          break;
        case 4:
          event = { type: "SCOPED", view: view(subset, 0, 0) };
          break;
        case 5:
          event = { type: "META_EDITED", relPath: target, meta: meta(nextInt(6)) };
          break;
        case 6:
          event = { type: "META_SAVED", entry: entry(target, { rating: nextInt(6) }) };
          break;
        case 7:
          event = { type: "META_FAILED", relPath: target };
          break;
        case 8:
          event = { type: "PAUSE" };
          break;
        case 9:
          event = { type: "RESUME" };
          break;
        default:
          event = { type: "CLOSE" };
          break;
      }
      state = reduceVault(state, event);
      assertInvariants(state);
    }
  }
});
