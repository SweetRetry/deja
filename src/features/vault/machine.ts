// The folder's lifecycle. Every bug this project hit came from the same shape:
// an async result landing in a state that no longer existed. Here each event
// declares which phases accept it, so a stale response is dropped instead of
// overwriting the present.
import type { AppSettings, Entry, EntryMeta, ModelFailure, ModelStatus, Scope, VaultView } from "../../lib/types.ts";
import type { Progress, SessionEvent } from "./events.ts";

export type Phase =
  | "idle"
  | "opening"
  /** Opened for the first time: waits for the user to pick what to index. */
  | "scoping"
  | "deriving"
  | "embedding"
  | "ready"
  | "paused"
  | "failed";

/** The Gemini side. `key` is the stored key's last four characters: undefined
 *  until the backend answers, null when none is stored. `health` is what the
 *  last call said; unknown until one is made. */
export type Model = { key: string | null | undefined; health: "unknown" | "ready" | ModelFailure };

type IndexPhase = Extract<Phase, "deriving" | "embedding">;

/** The open folder, with every file stored once by path. Result lists hold paths. */
export type Library = {
  root: string;
  folders: string[];
  scope: Scope;
  byPath: Record<string, Entry>;
  /** Files under each folder path; "" is the whole vault. */
  counts: Record<string, number>;
  /** Files at the vault's root, in no folder. */
  unfiled: number;
};

/** An edit not yet confirmed by disk, and the entry to return to if it fails. */
type Saving = { count: number; original: Entry };

export type VaultState = {
  phase: Phase;
  /** Where resume returns to; set only while paused. */
  pausedFrom: IndexPhase | null;
  /** The folder asked for while opening; then the one open. */
  path: string | null;
  library: Library | null;
  progress: Progress;
  model: Model;
  /** Bumped when Gemini turns ready, so the last search can be replayed. */
  modelEpoch: number;
  /** Bumped whenever the files behind the current results changed. */
  revision: number;
  /** Why the last open failed, worded by the backend. */
  error: string | null;
  /** Null until the backend answers. */
  settings: AppSettings | null;
  saving: Record<string, Saving>;
};

const noProgress: Progress = { indexed: 0, embedded: 0, total: 0, remaining: 0 };

export const initialVault: VaultState = {
  phase: "idle",
  pausedFrom: null,
  path: null,
  library: null,
  progress: noProgress,
  model: { key: undefined, health: "unknown" },
  modelEpoch: 0,
  revision: 0,
  error: null,
  settings: null,
  saving: {},
};

function phaseFor({ embedded, total, remaining }: Progress): Phase {
  if (remaining > 0) return "deriving";
  if (embedded < total) return "embedding";
  return "ready";
}

function progressOf(view: VaultView): Progress {
  return { indexed: view.indexed, embedded: view.embedded, total: view.total, remaining: view.remaining };
}

function metaOf(entry: Entry): EntryMeta {
  return { tags: entry.tags, rating: entry.rating, note: entry.note, source: entry.source };
}

/** A fresh entry from disk, except that an edit still being written keeps its local value. */
function adopt(entry: Entry, byPath: Record<string, Entry>, saving: Record<string, Saving>): Entry {
  const local = saving[entry.relPath] ? byPath[entry.relPath] : undefined;
  return local ? { ...entry, ...metaOf(local) } : entry;
}

/** Adds fresh entries to the ones held: a search answer lists only some files. */
function merge(byPath: Record<string, Entry>, fresh: Entry[], saving: Record<string, Saving>): Record<string, Entry> {
  const next = { ...byPath };
  for (const entry of fresh) next[entry.relPath] = adopt(entry, byPath, saving);
  return next;
}

function libraryOf(view: VaultView, saving: Record<string, Saving>, previous: Library | null): Library {
  const counts: Record<string, number> = { "": view.entries.length };
  for (const entry of view.entries) {
    const parts = entry.relPath.split("/");
    for (let i = 1; i < parts.length; i += 1) {
      const key = parts.slice(0, i).join("/");
      counts[key] = (counts[key] ?? 0) + 1;
    }
  }
  return {
    root: view.root,
    folders: view.folders,
    scope: view.scope,
    // A view lists every file, so a file missing from it is gone.
    byPath: Object.fromEntries(view.entries.map((entry) => [entry.relPath, adopt(entry, previous?.byPath ?? {}, saving)])),
    counts,
    unfiled: view.entries.filter((entry) => !entry.relPath.includes("/")).length,
  };
}

/** Whether a query is ranked by picture content: switched on, with a key to ask Gemini with. */
export function semanticOn(vault: Pick<VaultState, "settings" | "model">): boolean {
  return Boolean(vault.settings?.semantic && vault.model.key);
}

/** Moves health; turning ready bumps the epoch so the last search replays. */
function withHealth(vault: VaultState, key: string | null | undefined, health: Model["health"]): VaultState {
  if (vault.model.key === key && vault.model.health === health) return vault;
  const epoch = health === "ready" && vault.model.health !== "ready" ? vault.modelEpoch + 1 : vault.modelEpoch;
  return { ...vault, model: { key, health }, modelEpoch: epoch };
}

function healthOf({ failure }: ModelStatus, tried: boolean): Model["health"] {
  return failure ?? (tried ? "ready" : "unknown");
}

/** Only these phases may run a slice; everything else drops the tick. */
export function shouldIndex(vault: VaultState): boolean {
  return vault.phase === "deriving" || vault.phase === "embedding";
}

export function reduceVault(vault: VaultState, event: SessionEvent): VaultState {
  switch (event.type) {
    case "OPEN":
      if (vault.phase === "opening") return vault;
      return { ...vault, phase: "opening", error: null, pausedFrom: null, path: event.path };

    case "OPENED":
      // A slow open that lands after the user closed the folder is stale.
      if (vault.phase !== "opening") return vault;
      return {
        ...vault,
        // Nothing is indexed before the user has said what to index.
        phase: event.view.scope.chosen ? phaseFor(progressOf(event.view)) : "scoping",
        path: event.view.root,
        library: libraryOf(event.view, {}, null),
        progress: progressOf(event.view),
        saving: {},
        error: null,
      };

    case "OPEN_FAILED":
      if (vault.phase !== "opening") return vault;
      return { ...vault, phase: "failed", error: event.error, path: null, library: null };

    case "CLOSE":
      // Gemini's state and the settings outlive the folder.
      return { ...initialVault, model: vault.model, modelEpoch: vault.modelEpoch, settings: vault.settings };

    case "RESCANNED":
    case "SCOPED": {
      // Counts always update; the phase only moves while the folder is being
      // worked on or has settled. A pause holds, and so does an unanswered
      // scope question unless this is its answer.
      if (!vault.library || vault.phase === "opening") return vault;
      const held = vault.phase === "paused" || (vault.phase === "scoping" && event.type !== "SCOPED");
      return {
        ...vault,
        library: libraryOf(event.view, vault.saving, vault.library),
        progress: progressOf(event.view),
        phase: held ? vault.phase : phaseFor(progressOf(event.view)),
        revision: vault.revision + 1,
      };
    }

    case "SLICE":
      if (!shouldIndex(vault)) return vault;
      return {
        ...vault,
        phase: phaseFor(event.progress),
        progress: event.progress,
        revision: event.changed ? vault.revision + 1 : vault.revision,
      };

    case "PAUSE":
      // Pausing a settled folder is allowed: it stops work that a new file
      // would otherwise start the moment it lands.
      if (vault.phase !== "ready" && !shouldIndex(vault)) return vault;
      return {
        ...vault,
        phase: "paused",
        pausedFrom: vault.phase === "ready" ? "deriving" : (vault.phase as IndexPhase),
      };

    case "RESUME":
      if (vault.phase !== "paused") return vault;
      return { ...vault, phase: vault.pausedFrom ?? "deriving", pausedFrom: null };

    case "MODEL_LOADED":
      return withHealth(vault, event.status.key, healthOf(event.status, false));

    case "KEY_SET":
      return withHealth(vault, event.status.key, event.status.key ? healthOf(event.status, true) : "unknown");

    case "MODEL_READY":
      return withHealth(vault, vault.model.key, "ready");

    case "MODEL_FAILED":
      return withHealth(vault, vault.model.key, event.failure);

    case "SETTINGS":
      return { ...vault, settings: event.settings };

    case "META_EDITED": {
      const entry = vault.library?.byPath[event.relPath];
      if (!vault.library || !entry) return vault;
      const pending = vault.saving[event.relPath];
      return {
        ...vault,
        library: { ...vault.library, byPath: { ...vault.library.byPath, [event.relPath]: { ...entry, ...event.meta } } },
        saving: {
          ...vault.saving,
          [event.relPath]: { count: (pending?.count ?? 0) + 1, original: pending?.original ?? entry },
        },
      };
    }

    case "META_SAVED":
    case "META_FAILED": {
      const relPath = event.type === "META_SAVED" ? event.entry.relPath : event.relPath;
      const pending = vault.saving[relPath];
      if (!vault.library || !pending) return vault;
      // A later edit is still in flight and carries the whole meta; it decides.
      if (pending.count > 1) {
        return { ...vault, saving: { ...vault.saving, [relPath]: { ...pending, count: pending.count - 1 } } };
      }
      const { [relPath]: _, ...saving } = vault.saving;
      const settled = event.type === "META_SAVED" ? event.entry : pending.original;
      return { ...vault, saving, library: { ...vault.library, byPath: { ...vault.library.byPath, [relPath]: settled } } };
    }

    case "RESULTS":
      // Search answers carry the freshest entries (thumbnails, colors).
      if (!vault.library || event.response.entries.length === 0) return vault;
      return {
        ...vault,
        library: { ...vault.library, byPath: merge(vault.library.byPath, event.response.entries, vault.saving) },
      };

    default:
      return vault;
  }
}
