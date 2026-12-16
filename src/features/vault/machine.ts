import type { AppSettings, Entry, EntryMeta, ModelFailure, ModelStatus, Scope, VaultView } from "../../lib/types.ts";
import type { Progress, SessionEvent } from "./events.ts";

export type Phase =
  | "idle"
  | "opening"
  | "scoping"
  | "deriving"
  | "embedding"
  | "ready"
  | "paused"
  | "failed";

export type Model = { key: string | null | undefined; health: "unknown" | "ready" | ModelFailure };

type IndexPhase = Extract<Phase, "deriving" | "embedding">;

export type Library = {
  root: string;
  folders: string[];
  scope: Scope;
  byPath: Record<string, Entry>;
  counts: Record<string, number>;
};

type Saving = { count: number; original: Entry };

export type VaultState = {
  phase: Phase;
  pausedFrom: IndexPhase | null;
  path: string | null;
  library: Library | null;
  progress: Progress;
  model: Model;
  modelEpoch: number;
  revision: number;
  error: string | null;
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

function adopt(entry: Entry, byPath: Record<string, Entry>, saving: Record<string, Saving>): Entry {
  const local = saving[entry.relPath] ? byPath[entry.relPath] : undefined;
  return local ? { ...entry, ...metaOf(local) } : entry;
}

function merge(byPath: Record<string, Entry>, fresh: Entry[], saving: Record<string, Saving>): Record<string, Entry> {
  const next = { ...byPath };
  for (const entry of fresh) next[entry.relPath] = adopt(entry, byPath, saving);
  return next;
}

function pruneSaving(saving: Record<string, Saving>, byPath: Record<string, Entry>): Record<string, Saving> {
  const entries = Object.entries(saving);
  if (entries.length === 0) return saving;
  let changed = false;
  const next: Record<string, Saving> = {};
  for (const [key, value] of entries) {
    if (key in byPath) {
      next[key] = value;
    } else {
      changed = true;
    }
  }
  return changed ? next : saving;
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
    byPath: Object.fromEntries(view.entries.map((entry) => [entry.relPath, adopt(entry, previous?.byPath ?? {}, saving)])),
    counts,
  };
}

export function semanticOn(vault: Pick<VaultState, "settings" | "model">): boolean {
  return Boolean(vault.settings?.semantic && vault.model.key);
}

function withHealth(vault: VaultState, key: string | null | undefined, health: Model["health"]): VaultState {
  if (vault.model.key === key && vault.model.health === health) return vault;
  const epoch = health === "ready" && vault.model.health !== "ready" ? vault.modelEpoch + 1 : vault.modelEpoch;
  return { ...vault, model: { key, health }, modelEpoch: epoch };
}

function healthOf({ failure }: ModelStatus, tried: boolean): Model["health"] {
  return failure ?? (tried ? "ready" : "unknown");
}

export function shouldIndex(vault: VaultState): boolean {
  return vault.phase === "deriving" || vault.phase === "embedding";
}

export function reduceVault(vault: VaultState, event: SessionEvent): VaultState {
  switch (event.type) {
    case "OPEN":
      if (vault.phase === "opening") return vault;
      return { ...vault, phase: "opening", error: null, pausedFrom: null, path: event.path };

    case "OPENED":
      if (vault.phase !== "opening") return vault;
      return {
        ...vault,
        phase: event.view.scope.chosen ? phaseFor(progressOf(event.view)) : "scoping",
        path: event.view.root,
        library: libraryOf(event.view, {}, null),
        progress: progressOf(event.view),
        saving: {},
        error: null,
      };

    case "OPEN_FAILED":
      if (vault.phase !== "opening") return vault;
      return { ...vault, phase: "failed", error: event.error, path: null, library: null, saving: {} };

    case "CLOSE":
      return { ...initialVault, model: vault.model, modelEpoch: vault.modelEpoch, settings: vault.settings };

    case "RESCANNED":
    case "SCOPED": {
      if (!vault.library || vault.phase === "opening") return vault;
      const library = libraryOf(event.view, vault.saving, vault.library);
      const saving = pruneSaving(vault.saving, library.byPath);
      const held = vault.phase === "paused" || (vault.phase === "scoping" && event.type !== "SCOPED");
      return {
        ...vault,
        library,
        saving,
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
      const current = vault.library?.byPath[relPath];
      if (!vault.library || !pending || !current) return vault;
      if (pending.count > 1) {
        const original = event.type === "META_SAVED" ? event.entry : pending.original;
        return { ...vault, saving: { ...vault.saving, [relPath]: { count: pending.count - 1, original } } };
      }
      const { [relPath]: _, ...saving } = vault.saving;
      const settled = event.type === "META_SAVED" ? event.entry : { ...current, ...metaOf(pending.original) };
      return { ...vault, saving, library: { ...vault.library, byPath: { ...vault.library.byPath, [relPath]: settled } } };
    }

    case "RESULTS":
      if (!vault.library || event.response.entries.length === 0) return vault;
      return {
        ...vault,
        library: { ...vault.library, byPath: merge(vault.library.byPath, event.response.entries, vault.saving) },
      };

    default:
      return vault;
  }
}
