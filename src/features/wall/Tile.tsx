import { memo, useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { MagnifyingGlassPlusIcon, StarIcon } from "@phosphor-icons/react";
import { clickTile, findSimilarFromHere, openViewer, select } from "@/features/browse/commands";
import { dragEntries } from "@/features/browse/drag";
import { useSession } from "@/app/store";
import { GROW, mediaLayoutId, SWAP } from "@/features/viewer/shared";
import { DrawnCheck } from "@/components/ui/drawn-check";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { fileUrl, thumbUrl } from "@/lib/bridge";
import type { Entry, SearchScore } from "@/lib/types";
import { cn } from "@/lib/utils";

const PREVIEW_DELAY = 200;

type Props = {
  entry: Entry;
  x: number;
  y: number;
  width: number;
  height: number;
  selected: boolean;
  picked: boolean;
  score: SearchScore | undefined;
  note?: string;
  dim: boolean;
  showNames: boolean;
  root: string | null;
};

function Rating({ rating, className }: { rating: number; className?: string }) {
  if (rating <= 0) return null;
  return (
    <span
      className={cn(
        "flex shrink-0 items-center gap-px rounded-full bg-background/80 px-1.5 py-0.5 text-foreground backdrop-blur-sm",
        className,
      )}
      role="img"
      aria-label={`${rating} 星`}
      data-testid="tile-rating"
      data-rating={rating}
    >
      {Array.from({ length: rating }, (_, index) => (
        <StarIcon key={index} size={10} weight="fill" aria-hidden />
      ))}
    </span>
  );
}

function ClipPreview({ entry, root }: { entry: Entry; root: string }) {
  return (
    <video
      src={fileUrl(root, entry)}
      poster={thumbUrl(entry) || undefined}
      muted
      loop
      autoPlay
      playsInline
      preload="auto"
      aria-hidden
      data-testid="tile-preview"
      className="size-full object-cover"
    />
  );
}

function SimilarButton({ relPath }: { relPath: string }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label="查找相似素材"
            onClick={() => findSimilarFromHere(relPath)}
            className="absolute top-1.5 right-1.5 flex size-6 items-center justify-center rounded-full bg-background/80 text-foreground opacity-0 backdrop-blur-sm transition-opacity outline-none group-hover:opacity-100 group-has-focus-visible:opacity-100 hover:bg-background focus-visible:ring-2 focus-visible:ring-ring"
          />
        }
      >
        <MagnifyingGlassPlusIcon size={14} aria-hidden />
      </TooltipTrigger>
      <TooltipContent>查找相似素材</TooltipContent>
    </Tooltip>
  );
}

function SharedThumb({ entry }: { entry: Entry }) {
  const viewing = useSession((s) => s.browse.viewing);
  const wasViewing = useRef(viewing);
  useEffect(() => {
    wasViewing.current = viewing;
  });
  return (
    <motion.img
      layoutId={mediaLayoutId(entry.relPath)}
      transition={viewing || wasViewing.current ? GROW : SWAP}
      src={thumbUrl(entry)}
      alt={entry.name}
      loading="lazy"
      className="size-full object-cover"
    />
  );
}

export const Tile = memo(function Tile({
  entry,
  x,
  y,
  width,
  height,
  selected,
  picked,
  score,
  note,
  dim,
  showNames,
  root,
}: Props) {
  const { relPath } = entry;
  const match = score?.match ?? null;
  const [preview, setPreview] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const previewable = entry.kind === "video" && entry.indexed && !selected && root !== null;

  const stop = () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    setPreview(false);
  };
  const arm = () => {
    if (!previewable || preview || timer.current !== undefined) return;
    timer.current = window.setTimeout(() => setPreview(true), PREVIEW_DELAY);
  };
  useEffect(() => stop, []);
  useEffect(() => {
    if (!previewable) stop();
  }, [previewable]);

  return (
    <div
      onPointerEnter={arm}
      onPointerMove={arm}
      onPointerLeave={stop}
      style={{ position: "absolute", left: x, top: y, width }}
      data-dim={dim ? "true" : undefined}
      className={cn(
        "group transition-opacity",
        dim && "opacity-30 hover:opacity-100 has-focus-visible:opacity-100",
      )}
    >
      <button
        type="button"
        onClick={(event) => clickTile(relPath, event)}
        onDoubleClick={(event) => {
          if (event.metaKey || event.ctrlKey) return;
          select(relPath);
          openViewer();
        }}
        onContextMenu={() => {
          if (!picked) select(relPath);
        }}
        draggable
        onDragStart={(event) => dragEntries(event.dataTransfer, relPath)}
        title={entry.name}
        data-testid="thumb"
        data-rel-path={relPath}
        data-kind={entry.kind}
        data-picked={picked ? "true" : undefined}
        className="block w-full rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <div
          style={{ height }}
          className={cn(
            "relative overflow-hidden rounded-md bg-surface-1",
            selected || picked
              ? "ring-2 ring-ring ring-offset-2 ring-offset-background"
              : "group-hover:ring-1 group-hover:ring-border",
          )}
        >
          {!entry.indexed ? (
            <Skeleton className="size-full" />
          ) : selected ? (
            <SharedThumb entry={entry} />
          ) : preview && root ? (
            <ClipPreview entry={entry} root={root} />
          ) : (
            <img src={thumbUrl(entry)} alt={entry.name} loading="lazy" className="size-full object-cover" />
          )}
          <Rating rating={entry.rating} className="absolute right-1.5 bottom-1.5" />
          {picked ? (
            <motion.span
              aria-hidden
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", bounce: 0, duration: 0.25 }}
              className="absolute top-1.5 left-1.5 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground"
            >
              <DrawnCheck className="size-3" />
            </motion.span>
          ) : null}
        </div>
        {match != null || note || showNames ? (
          <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
            {note ? (
              <span className="shrink-0 tabular-nums text-foreground" data-testid="copy-note">
                {note}
              </span>
            ) : match != null ? (
              <span className="shrink-0 tabular-nums text-foreground" data-testid="score">
                匹配 {match}%
              </span>
            ) : null}
            {showNames ? <span className="min-w-0 flex-1 truncate">{entry.name}</span> : null}
          </div>
        ) : null}
      </button>
      {entry.indexed ? <SimilarButton relPath={relPath} /> : null}
    </div>
  );
});
