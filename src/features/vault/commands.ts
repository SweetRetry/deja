import { toast } from "sonner";
import { dispatch, session } from "@/app/store";
import { api } from "@/lib/bridge";
import { humanError, messageOf } from "@/lib/errors";
import { readStored, writeStored } from "@/lib/storage";
import type { AppSettings, ModelStatus } from "@/lib/types";

const LAST_VAULT = "deja.vault";

export async function openVault(path: string) {
  dispatch({ type: "OPEN", path });
  try {
    const view = await api.openVault(path, session().browse.sort);
    writeStored(LAST_VAULT, path);
    dispatch({ type: "OPENED", view });
  } catch (problem) {
    dispatch({ type: "OPEN_FAILED", error: messageOf(problem) });
  }
}

export function reopenLastVault() {
  const last = readStored(LAST_VAULT);
  if (last) void openVault(last);
}

export function closeVault() {
  writeStored(LAST_VAULT, null);
  dispatch({ type: "CLOSE" });
}

export function setPaused(paused: boolean) {
  dispatch({ type: paused ? "PAUSE" : "RESUME" });
}

export async function loadModel() {
  try {
    dispatch({ type: "MODEL_LOADED", status: await api.modelStatus() });
  } catch {
  }
}

export async function setKey(key: string): Promise<ModelStatus | null> {
  try {
    const status = await api.setKey(key);
    dispatch({ type: "KEY_SET", status });
    return status;
  } catch (problem) {
    toast.error(humanError(problem));
    return null;
  }
}

export function openKeyPage() {
  api.openKeyPage().catch((problem) => toast.error(humanError(problem)));
}

export async function loadSettings() {
  try {
    dispatch({ type: "SETTINGS", settings: await api.settings() });
  } catch {
  }
}

export async function saveSettings(next: AppSettings) {
  dispatch({ type: "SETTINGS", settings: next });
  try {
    dispatch({ type: "SETTINGS", settings: await api.saveSettings(next) });
  } catch (problem) {
    toast.error(humanError(problem));
    await loadSettings();
  }
}
