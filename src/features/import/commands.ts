import { toast } from "sonner";
import { dispatch, session } from "@/app/store";
import { api } from "@/lib/bridge";
import { humanError } from "@/lib/errors";
import type { ImportItem, ImportResponse } from "@/lib/types";

export type ImportResult = { imported: string[] } | { error: string };

async function land(run: () => Promise<ImportResponse>): Promise<ImportResult> {
  try {
    const res = await run();
    dispatch({ type: "RESCANNED", view: res.view, select: res.imported[0] });
    if (res.warning) toast.warning(humanError(res.warning));
    return { imported: res.imported };
  } catch (problem) {
    return { error: humanError(problem) };
  }
}

export function importDrop(items: ImportItem[]): Promise<ImportResult> {
  if (items.length === 0) return Promise.resolve({ error: humanError("not an image or video") });
  return land(() => api.importItems(session().browse.filter.folder, items));
}

export const importClipboard = () => land(() => api.importClipboard(session().browse.filter.folder));

export async function undoImport(relPaths: string[]): Promise<string | null> {
  try {
    const { removed, error, view } = await api.undoImport(relPaths);
    dispatch({ type: "RESCANNED", view });
    if (error) return `已撤回 ${removed.length} 项，其余没能撤回：${humanError(error)}`;
    return null;
  } catch (problem) {
    return humanError(problem);
  }
}
