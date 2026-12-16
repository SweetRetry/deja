import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { shownPaths } from "@/features/browse/browse";
import { isBelowMatch, usePreferences } from "@/features/settings/preferences";
import { moveTargets } from "@/features/sidebar/folder-tree";
import { semanticOn } from "@/features/vault/machine";
import type { Entry, SearchScore } from "@/lib/types";
import { baseName } from "@/lib/utils";
import { useSession, type Session } from "./store";

const NONE: Entry[] = [];
const NO_SCORES: Record<string, SearchScore> = {};

const scoresOf = (s: Session) => (s.browse.lens ? NO_SCORES : s.browse.results.scores);

export const useScores = () => useSession(scoresOf);

export function useWallEntries(): Entry[] {
  const hideUnder = usePreferences((p) => (p.belowMatch === "hide" ? p.minMatch : 0));
  return useSession(
    useShallow((s) => {
      const byPath = s.vault.library?.byPath;
      const paths = shownPaths(s.browse);
      if (!byPath || !paths) return NONE;
      const scores = scoresOf(s);
      return paths.flatMap((path) =>
        isBelowMatch(scores?.[path]?.match, hideUnder) ? [] : (byPath[path] ?? []),
      );
    }),
  );
}

export const useVaultPath = () =>
  useSession((s) => s.vault.library?.root ?? (s.vault.phase === "opening" ? s.vault.path : null));

export const useWallLoading = () => useSession((s) => s.vault.phase === "opening" || shownPaths(s.browse) === null);

export const useSelectedEntry = (): Entry | null =>
  useSession((s) => (s.browse.selected ? (s.vault.library?.byPath[s.browse.selected] ?? null) : null));

export const useRoot = () => useSession((s) => s.vault.library?.root ?? null);

export const useDropTarget = () =>
  useSession((s) => {
    const root = s.vault.library?.root;
    if (!root) return null;
    return baseName(s.browse.filter.folder, baseName(root, root));
  });

export const useSemanticEnabled = () => useSession((s) => semanticOn(s.vault));

export function useMoveTargets() {
  const folders = useSession((s) => s.vault.library?.folders);
  const root = useSession((s) => s.vault.library?.root ?? "");
  return useMemo(() => moveTargets(folders ?? [], baseName(root, "根目录")), [folders, root]);
}

export const usePicked = () => useSession((s) => s.browse.picked);
