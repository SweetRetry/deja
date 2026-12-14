import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { useSession } from "@/app/store";
import { folderPage } from "@/features/browse/browse";
import { filterWall } from "@/features/browse/commands";
import { UNFILED } from "@/features/browse/filter";
import { useFolderDrop } from "@/features/browse/use-folder-drop";
import { usePreferences } from "@/features/settings/preferences";
import { visibleFolders } from "@/features/sidebar/folder-tree";
import { thumbUrl } from "@/lib/bridge";
import { cn } from "@/lib/utils";
import { folderCards, type FolderCard } from "./folder-cards";
import { columnsFor, GAP } from "./layout";

/** A card never gets narrower than this; at the small tile size it spans two columns. */
const CARD_MIN = 160;

/** Where each picture sits in the folder: left, right and top as a share of the card. */
const SHEETS: Record<number, [number, number, number][]> = {
  1: [[14, 14, 12]],
  2: [
    [20, 10, 9],
    [10, 20, 15],
  ],
};

/** The cards for the page's subfolders; none off a folder page. */
export function useFolderCards(): FolderCard[] {
  const page = useSession((s) => folderPage(s.browse));
  const library = useSession(useShallow((s) => ({ folders: s.vault.library?.folders, counts: s.vault.library?.counts, byPath: s.vault.library?.byPath })));
  const showEmpty = usePreferences((p) => p.showEmptyFolders);
  return useMemo(() => {
    const { folders, counts, byPath } = library;
    if (page === null || !folders || !counts || !byPath) return [];
    return folderCards(visibleFolders(folders, counts, showEmpty, null), counts, Object.values(byPath), page);
  }, [page, library, showEmpty]);
}

/** The subfolders of a folder page, above its own files. The cards keep the
 *  wall's columns, so they line up with the tiles under them. */
export function FolderShelf({ cards, width, cell, files }: { cards: FolderCard[]; width: number; cell: number; files: number }) {
  const root = useSession((s) => s.browse.filter.folder === "");
  if (cards.length === 0) return null;
  const { columns, side } = columnsFor(width, cell);
  const span = Math.min(columns, Math.max(1, Math.ceil((CARD_MIN + GAP) / (side + GAP))));
  return (
    <section aria-label="子文件夹" className="flex flex-col gap-8 pb-8">
      <ul className="grid" style={{ gap: GAP, gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {cards.map((card) => (
          <li key={card.rel} style={{ gridColumn: `span ${span}` }}>
            <Folder card={card} />
          </li>
        ))}
      </ul>
      {root && files > 0 ? <h2 className="text-xs font-medium text-subtle-foreground">{UNFILED}</h2> : null}
    </section>
  );
}

/** A folder seen from the front: a back panel with its tab, up to two pictures
 *  slipped in, and the front panel with the name. Pointing lifts the pictures. */
function Folder({ card }: { card: FolderCard }) {
  const { over, dropProps } = useFolderDrop(card.rel);
  const sheets = SHEETS[card.covers.length] ?? [];
  return (
    <button
      type="button"
      onClick={() => filterWall({ folder: card.rel, direct: true })}
      aria-label={`${card.name}，${card.count} 项`}
      title={card.name}
      className="group/folder relative block aspect-4/3 w-full rounded-xl outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
      {...dropProps}
    >
      <span
        aria-hidden
        className="absolute top-0 left-0 h-3 w-2/5 rounded-tl-lg bg-surface-2"
        style={{ clipPath: "polygon(0 0, 90% 0, 100% 100%, 0 100%)" }}
      />
      <span
        aria-hidden
        className={cn(
          "absolute inset-x-0 top-2.5 bottom-0 rounded-xl rounded-tl-none bg-surface-2 transition-colors",
          over && "ring-2 ring-ring",
        )}
      />
      {card.covers.map((entry, index) => {
        const [left, right, top] = sheets[index] ?? [14, 14, 12];
        return (
          <span
            key={entry.relPath}
            aria-hidden
            className="absolute h-2/3 overflow-hidden rounded-md bg-surface-3 transition-transform duration-200 ease-out motion-safe:group-hover/folder:translate-y-(--lift) motion-safe:group-focus-visible/folder:translate-y-(--lift)"
            style={{ left: `${left}%`, right: `${right}%`, top: `${top}%`, "--lift": `${-6 - index * 3}px` } as React.CSSProperties}
          >
            <img src={thumbUrl(entry)} alt="" loading="lazy" draggable={false} className="size-full object-cover" />
          </span>
        );
      })}
      <span
        aria-hidden
        className="absolute inset-x-0 bottom-0 flex items-center gap-2 rounded-xl bg-surface-3 px-3"
        style={{ top: "76%" }}
      >
        <span className="truncate text-sm font-medium text-foreground">{card.name}</span>
        <span className="ml-auto shrink-0 text-xs text-subtle-foreground">{card.count}</span>
      </span>
    </button>
  );
}
