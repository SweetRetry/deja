import { MODEL_FAILURE_TEXT } from "../../lib/errors.ts";
import type { ModelFailure } from "../../lib/types.ts";
import type { VaultState } from "../vault/machine.ts";

export type Tone = "success" | "warning" | "muted";

/** `settings`: only the user can fix it there, so it gets its own line and a button. */
export type Notice = { text: string; settings: boolean };

export type IndexStatus = {
  tone: Tone;
  label: string;
  count?: { done: number; total: number };
  notice: Notice | null;
  /** Whether the pause button has anything to pause or resume. */
  pausable: boolean;
  paused: boolean;
};

const NO_KEY: Notice = { text: "填入 Gemini API key 后才能按画面内容搜索，现在仅匹配文件名、标签与备注。", settings: true };

const failureNotice = (failure: ModelFailure): Notice => ({
  text: MODEL_FAILURE_TEXT[failure],
  settings: failure === "badKey",
});

type Input = Pick<VaultState, "phase" | "progress" | "model" | "settings">;

function noticeFor({ model, settings }: Input): Notice | null {
  if (!settings?.semantic || model.key === undefined) return null;
  if (model.key === null) return NO_KEY;
  if (model.health === "unknown" || model.health === "ready") return null;
  return failureNotice(model.health);
}

/** What the sidebar footer says about background work; null when no folder is being worked on. */
export function indexStatus(vault: Input): IndexStatus | null {
  const { phase, progress, model } = vault;
  const notice = noticeFor(vault);
  const base = { notice, pausable: phase !== "opening" && phase !== "scoping", paused: phase === "paused" };

  switch (phase) {
    case "idle":
    case "failed":
      return null;
    case "opening":
      return { ...base, tone: "muted", label: "正在打开文件夹" };
    case "scoping":
      // Nothing runs until the user answers, so there is no Gemini notice either.
      return { ...base, notice: null, tone: "muted", label: "等待选择索引范围" };
    case "paused":
      return { ...base, tone: "warning", label: "索引已暂停" };
    case "deriving":
      return { ...base, tone: "muted", label: "生成预览", count: { done: progress.indexed, total: progress.total } };
    case "embedding":
      if (model.key === null) return { ...base, tone: "warning", label: "等待 API key" };
      if (notice) return { ...base, tone: "warning", label: "语义索引已暂停" };
      return { ...base, tone: "muted", label: "建立语义索引", count: { done: progress.embedded, total: progress.total } };
    case "ready":
      return { ...base, tone: "success", label: "索引已完成" };
  }
}
