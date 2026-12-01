import { MODEL_FAILURE_TEXT } from "../../lib/errors.ts";
import type { VaultState } from "../vault/machine.ts";

export type Tone = "success" | "warning" | "muted";

export type IndexStatus = {
  tone: Tone;
  label: string;
  /** How far the current stage is; the footer draws it as a bar. */
  count?: { done: number; total: number };
  /** Why semantic indexing stopped, shown on hover. */
  hint: string | null;
  /** Only the user can fix it: a click on the label asks for a key. */
  askKey: boolean;
  /** Whether the pause button has anything to pause or resume. */
  pausable: boolean;
  paused: boolean;
};

type Input = Pick<VaultState, "phase" | "pausedFrom" | "progress" | "model" | "settings">;

function geminiState({ model, settings }: Input): { hint: string | null; askKey: boolean } {
  if (!settings?.semantic || model.key === undefined) return { hint: null, askKey: false };
  if (model.key === null) return { hint: "填入 Gemini API key 后才能按画面内容搜索", askKey: true };
  if (model.health === "unknown" || model.health === "ready") return { hint: null, askKey: false };
  return { hint: MODEL_FAILURE_TEXT[model.health], askKey: model.health === "badKey" };
}

/** A stage that has nothing left has no bar to show. */
function unfinished(done: number, total: number) {
  return done < total ? { done, total } : undefined;
}

/** What the sidebar footer says about background work; null when no folder is being worked on. */
export function indexStatus(vault: Input): IndexStatus | null {
  const { phase, pausedFrom, progress, model } = vault;
  const gemini = geminiState(vault);
  const base = { ...gemini, pausable: phase !== "opening" && phase !== "scoping", paused: phase === "paused" };
  const previews = unfinished(progress.indexed, progress.total);
  const vectors = unfinished(progress.embedded, progress.total);

  switch (phase) {
    case "idle":
    case "failed":
      return null;
    case "opening":
      return { ...base, tone: "muted", label: "正在打开文件夹" };
    case "scoping":
      // Nothing runs until the user answers, so Gemini has nothing to say either.
      return { ...base, hint: null, askKey: false, tone: "muted", label: "等待选择索引范围" };
    case "paused":
      return { ...base, tone: "warning", label: "索引已暂停", count: pausedFrom === "embedding" ? vectors : previews };
    case "deriving":
      return { ...base, tone: "muted", label: "生成预览", count: previews };
    case "embedding":
      if (model.key === null) return { ...base, tone: "warning", label: "等待 API key", count: vectors };
      if (gemini.hint) return { ...base, tone: "warning", label: "语义索引已暂停", count: vectors };
      return { ...base, tone: "muted", label: "建立语义索引", count: vectors };
    case "ready":
      return { ...base, tone: "success", label: "索引已完成" };
  }
}
