import { toast } from "sonner";
import { create } from "zustand";
import { dispatch } from "@/app/store";
import { api } from "@/lib/bridge";
import { humanError } from "@/lib/errors";

export const useScopeEditor = create<{ open: boolean }>()(() => ({ open: false }));

export const editScope = (open = true) => useScopeEditor.setState({ open });

export async function chooseScope(excluded: string[]): Promise<boolean> {
  try {
    dispatch({ type: "SCOPED", view: await api.setScope(excluded) });
    return true;
  } catch (problem) {
    toast.error(humanError(problem));
    return false;
  }
}
