import { useCallback, useEffect, useMemo, useState } from "react";
import { useSession, type Session } from "@/app/store";
import { useRoot, useScores, useWallEntries, useWallLoading } from "@/app/selectors";
import { clearPicked, openViewer, pickAll, select } from "@/features/browse/commands";
import { isBelowMatch, THUMB_WIDTH, usePreferences } from "@/features/settings/preferences";
import { Skeleton } from "@/components/ui/skeleton";
import type { DuplicateGroup, Entry } from "@/lib/types";
import { useHotkey } from "@/lib/use-hotkey";
import { cn } from "@/lib/utils";
import { FolderShelf, useFolderCards } from "./FolderShelf";
import { CAPTION_HEIGHT, GAP, layout, step, WALL_PAD } from "./layout";
import { Tile } from "./Tile";
import { TileMenu } from "./TileMenu";
import { useReveal } from "./use-reveal";
import { useViewport } from "./use-viewport";

const OVERSCAN = 600;
const NO_NOTES = new Map<string, string>();

/** Changes whenever the result set means something new; the wall returns to the top. */
const scrollKeyOf = (s: Session) => {
  const { query, filter, sort, ranking, lens } = s.browse;
  return JSON.stringify([query.trim(), filter, sort, ranking, lens?.kind ?? null, lens?.kind === "similar" ? lens.source : null]);
};

const groupsOf = (s: Session) => (s.browse.lens?.kind === "duplicates" ? s.browse.copies : null);

/** Under each copy: whether it is the one to keep, and its size to judge by. */
function copyNotes(groups: DuplicateGroup[] | null, byPath: Record<string, Entry> | undefined) {
  if (!groups || !byPath) return NO_NOTES;
  const notes = new Map<string, string>();
  for (const group of groups) {
    group.paths.forEach((path, index) => {
      const entry = byPath[path];
      const size = entry?.width && entry.height ? ` · ${entry.width}×${entry.height}` : "";
      notes.set(path, `${index === 0 ? "保留" : group.exact ? "相同副本" : "相近副本"}${size}`);
    });
  }
  return notes;
}

/** First load: tiles in the wall's own shape, never a spinner. */
function WallSkeleton({ cell }: { cell: number }) {
  return (
    <div
      className="grid grid-cols-(--columns) content-start"
      style={{ gap: GAP, "--columns": `repeat(auto-fill, minmax(${cell}px, 1fr))` } as React.CSSProperties}
      aria-busy
    >
      {Array.from({ length: 12 }, (_, index) => (
        <Skeleton key={index} className="aspect-square" />
      ))}
    </div>
  );
}

export function Wall({ empty }: { empty: React.ReactNode }) {
  const entries = useWallEntries();
  const loading = useWallLoading();
  const pending = useSession((s) => s.browse.pending);
  const selected = useSession((s) => s.browse.selected);
  const pickedPaths = useSession((s) => s.browse.picked);
  const picked = useMemo(() => new Set(pickedPaths), [pickedPaths]);
  const viewing = useSession((s) => s.browse.viewing);
  const groups = useSession(groupsOf);
  const byPath = useSession((s) => s.vault.library?.byPath);
  const notes = useMemo(() => copyNotes(groups, byPath), [groups, byPath]);
  const breaks = useMemo(() => (groups ? new Set(groups.map((group) => group.paths[0] ?? "")) : undefined), [groups]);
  const scores = useScores();
  const scrollKey = useSession(scrollKeyOf);
  const mode = usePreferences((p) => p.layout);
  const cell = usePreferences((p) => THUMB_WIDTH[p.size]);
  const showNames = usePreferences((p) => p.showNames);
  const root = useRoot();
  const dimUnder = usePreferences((p) => (p.belowMatch === "dim" ? p.minMatch : 0));
  const { viewport, attach, box, scrollTop } = useViewport();
  const width = Math.max(0, box.width - 2 * WALL_PAD.x);
  const cards = useFolderCards();
  // The tiles start under the folder cards; their own coordinates begin at 0.
  const [shelf, setShelf] = useState(0);
  const measureShelf = useCallback((node: HTMLDivElement) => {
    const observer = new ResizeObserver(() => setShelf(node.offsetHeight));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    viewport.current?.scrollTo({ top: 0 });
  }, [viewport, scrollKey]);
  // The viewer owns its keys while open; Esc leaves a lens only once nothing is picked.
  useHotkey("mod+a", pickAll, { enabled: !viewing && entries.length > 1 });
  useHotkey("escape", clearPicked, { enabled: !viewing && pickedPaths.length > 0 });

  const { placed, height } = useMemo(
    () =>
      layout(entries, {
        width,
        cell,
        uniform: mode === "grid",
        caption: CAPTION_HEIGHT,
        breaks,
      }),
    [entries, width, cell, mode, breaks],
  );
  useReveal(viewport, placed, shelf);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    // Tab can put focus on a tile other than the selected one; keys act from
    // the tile that shows the focus ring.
    const focused = event.target instanceof HTMLElement ? event.target.dataset.relPath : undefined;
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      if (focused) select(focused);
      openViewer();
      return;
    }
    const next = step(placed, focused ?? selected, event.key);
    if (next === undefined) return;
    event.preventDefault();
    if (next) select(next, true);
  };

  const top = scrollTop - shelf - OVERSCAN;
  const bottom = scrollTop - shelf + box.height + OVERSCAN;
  return (
    <TileMenu className={cn("flex min-h-0 flex-1 flex-col transition-opacity", pending && "opacity-60")}>
      {/* The scroll box is mounted before the files are, so the wall is measured
          at its final width: the first tiles land at their final size instead of
          being laid out once at zero width and resized on the next frame. */}
      <div
        ref={attach}
        className="min-h-0 flex-1 overflow-y-auto pb-4"
        style={{ paddingInline: WALL_PAD.x, paddingTop: WALL_PAD.top }}
        data-testid="grid"
        data-layout={mode}
      >
        <div ref={measureShelf}>
          <FolderShelf cards={cards} width={width} cell={cell} files={entries.length} />
        </div>
        {entries.length === 0 ? (
          loading ? (
            <WallSkeleton cell={cell} />
          ) : cards.length > 0 ? null : (
            <div className="flex min-h-full flex-col">{empty}</div>
          )
        ) : (
          // Keys belong to the tiles, not to the scroll box: the empty state's
          // path field sits in the same box and keeps its own Enter.
          <div style={{ height, position: "relative" }} onKeyDown={onKeyDown}>
            {placed
              // The selected tile always renders: it holds the keyboard focus and
              // the picture the viewer grows from, even when scrolled away.
              .filter(
                (tile) =>
                  (tile.y + tile.height + CAPTION_HEIGHT > top && tile.y < bottom) || tile.entry.relPath === selected,
              )
              .map((tile) => (
                <Tile
                  key={tile.entry.relPath}
                  entry={tile.entry}
                  x={tile.x}
                  y={tile.y}
                  width={tile.width}
                  height={tile.height}
                  selected={tile.entry.relPath === selected}
                  picked={picked.has(tile.entry.relPath)}
                  score={scores[tile.entry.relPath]}
                  note={notes.get(tile.entry.relPath)}
                  dim={isBelowMatch(scores[tile.entry.relPath]?.match, dimUnder)}
                  showNames={showNames}
                  root={root}
                />
              ))}
          </div>
        )}
      </div>
    </TileMenu>
  );
}
