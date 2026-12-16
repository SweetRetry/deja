import { MODEL_FAILURE_TEXT } from "../../lib/errors.ts";
import type { VaultState } from "../vault/machine.ts";

export type Tone = "success" | "warning" | "muted";

export type IndexStatus = {
  tone: Tone;
  label: string;
  progress: number | null;
  total: number;
  hint: string | null;
  askKey: boolean;
  pausable: boolean;
  paused: boolean;
};

type Input = Pick<VaultState, "phase" | "progress" | "model" | "settings">;

function geminiState({ model, settings }: Input): { hint: string | null; askKey: boolean } {
  if (!settings?.semantic || model.key === undefined) return { hint: null, askKey: false };
  if (model.key === null) return { hint: "填入 Gemini API key 后才能按画面内容搜索", askKey: true };
  if (model.health === "unknown" || model.health === "ready") return { hint: null, askKey: false };
  return { hint: MODEL_FAILURE_TEXT[model.health], askKey: model.health === "badKey" };
}

function share({ progress, settings }: Input): number {
  const { indexed, embedded, total } = progress;
  if (total === 0) return 1;
  return settings?.semantic ? (indexed + embedded) / (2 * total) : indexed / total;
}

export function indexStatus(vault: Input): IndexStatus | null {
  const { phase, model } = vault;
  const gemini = geminiState(vault);
  const base = {
    ...gemini,
    progress: share(vault),
    total: vault.progress.total,
    pausable: phase !== "opening" && phase !== "scoping",
    paused: phase === "paused",
  };

  switch (phase) {
    case "idle":
    case "failed":
      return null;
    case "opening":
      return { ...base, progress: null, tone: "muted", label: "正在打开文件夹" };
    case "scoping":
      return { ...base, progress: null, hint: null, askKey: false, tone: "muted", label: "等待选择索引范围" };
    case "paused":
      return { ...base, tone: "warning", label: "索引已暂停" };
    case "deriving":
      return { ...base, tone: "muted", label: "生成预览" };
    case "embedding":
      if (model.key === null) return { ...base, tone: "warning", label: "等待 API key" };
      if (gemini.hint) return { ...base, tone: "warning", label: "语义索引已暂停" };
      return { ...base, tone: "muted", label: "建立语义索引" };
    case "ready":
      return { ...base, progress: 1, tone: "success", label: "索引已完成" };
  }
}
