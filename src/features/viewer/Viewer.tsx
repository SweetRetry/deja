import { useRef, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { ClipboardTextIcon, FolderOpenIcon, TrashIcon, XIcon } from "@phosphor-icons/react";
import { AnimatePresence, motion, type Transition } from "motion/react";
import { useRoot, useSelectedEntry, useWallEntries } from "@/app/selectors";
import { useSession } from "@/app/store";
import { Button } from "@/components/ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { closeViewer, copyEntries, revealEntry, select, trashEntries } from "@/features/browse/commands";
import { FILE_KEYS, FileMenuItems } from "@/features/wall/TileMenu";
import { fileUrl, thumbUrl } from "@/lib/bridge";
import type { Entry } from "@/lib/types";
import { Filmstrip } from "./Filmstrip";
import { GROW, mediaLayoutId, SWAP } from "./shared";

function fit(entry: Entry): React.CSSProperties | undefined {
  const { width, height } = entry;
  if (!width || !height) return undefined;
  return {
    aspectRatio: `${width} / ${height}`,
    width: `min(100cqw, 100cqh * ${width / height}, ${width}px)`,
  };
}

function Picture({ entry, root, transition }: { entry: Entry; root: string; transition: Transition }) {
  const [loaded, setLoaded] = useState(false);
  const thumb = thumbUrl(entry);
  const shared = {
    layoutId: mediaLayoutId(entry.relPath),
    transition,
    className: "max-h-full max-w-full bg-cover bg-center bg-no-repeat object-contain",
  };

  if (entry.kind === "video") {
    return (
      <motion.video {...shared} style={fit(entry)} src={fileUrl(root, entry)} poster={thumb || undefined} controls autoPlay />
    );
  }
  const placeholder = thumb && !loaded ? { backgroundImage: `url("${thumb}")` } : undefined;
  return (
    <motion.img
      {...shared}
      style={{ ...fit(entry), ...placeholder }}
      src={fileUrl(root, entry)}
      alt={entry.name}
      onLoad={() => setLoaded(true)}
    />
  );
}

function Action({ label, keys, onClick, children }: { label: string; keys?: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Button variant="ghost" size="icon-sm" aria-label={label} onClick={onClick} />}>
        {children}
      </TooltipTrigger>
      <TooltipContent>
        {label}
        {keys ? <span className="ml-2 text-muted-foreground">{keys}</span> : null}
      </TooltipContent>
    </Tooltip>
  );
}

function closeOnSelf(event: React.MouseEvent) {
  if (event.target === event.currentTarget) closeViewer();
}

function ViewerContent() {
  const entry = useSelectedEntry();
  const root = useRoot();
  const entries = useWallEntries();
  const popup = useRef<HTMLDivElement>(null);
  const [origin, setOrigin] = useState(entry?.relPath ?? null);
  if (origin !== null && entry && entry.relPath !== origin) setOrigin(null);

  if (!entry || !root) return null;
  const index = entries.findIndex((other) => other.relPath === entry.relPath);
  const previous = index > 0 ? entries[index - 1] : undefined;
  const next = index >= 0 ? entries[index + 1] : undefined;

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.target instanceof HTMLVideoElement || event.metaKey || event.ctrlKey || event.altKey) return;
    const to = event.key === "ArrowLeft" ? previous : event.key === "ArrowRight" ? next : undefined;
    if (to) select(to.relPath, true);
    else if (event.key === " ") closeViewer();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <>
      <Dialog.Backdrop
        hidden={false}
        render={<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />}
        className="fixed inset-0 z-50 bg-background"
      />
      <Dialog.Popup
        ref={popup}
        hidden={false}
        initialFocus={popup}
        data-viewer=""
        render={<motion.div exit={{ opacity: 0 }} />}
        onKeyDown={onKeyDown}
        className="fixed inset-0 z-50 flex flex-col outline-none"
      >
        <motion.header
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          onClick={closeOnSelf}
          className="relative flex h-12 shrink-0 items-center justify-center px-44"
        >
          <Dialog.Title className="pointer-events-none truncate text-sm font-medium text-foreground">
            {entry.name}
          </Dialog.Title>
          <div className="absolute right-2 flex items-center gap-1">
            <Action label="拷贝路径" keys={FILE_KEYS.copyPath} onClick={() => void copyEntries([entry.relPath], "path")}>
              <ClipboardTextIcon aria-hidden />
            </Action>
            <Action label="在访达中显示" onClick={() => revealEntry(entry.relPath)}>
              <FolderOpenIcon aria-hidden />
            </Action>
            <Action label="移到废纸篓" keys={FILE_KEYS.trash} onClick={() => void trashEntries([entry.relPath])}>
              <TrashIcon aria-hidden />
            </Action>
            <Dialog.Close render={<Button variant="ghost" size="icon-sm" aria-label="关闭预览" />}>
              <XIcon aria-hidden />
            </Dialog.Close>
          </div>
        </motion.header>
        <ContextMenu>
          <ContextMenuTrigger
            onClick={closeOnSelf}
            className="flex min-h-0 flex-1 items-center justify-center px-6 pb-4 @container-size"
          >
            <Picture key={entry.relPath} entry={entry} root={root} transition={origin === null ? SWAP : GROW} />
          </ContextMenuTrigger>
          <ContextMenuContent>
            <FileMenuItems count={1} viewer />
          </ContextMenuContent>
        </ContextMenu>
        {index >= 0 && entries.length > 1 ? (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="shrink-0 px-6 pb-4">
            <div className="mb-1 text-center text-xs text-muted-foreground tabular-nums">
              {index + 1} / {entries.length}
            </div>
            <Filmstrip entries={entries} index={index} />
          </motion.div>
        ) : null}
      </Dialog.Popup>
    </>
  );
}

export function Viewer() {
  const viewing = useSession((s) => s.browse.viewing);
  return (
    <Dialog.Root open={viewing} onOpenChange={(open) => !open && closeViewer()}>
      <AnimatePresence>
        {viewing ? (
          <Dialog.Portal keepMounted key="viewer">
            <ViewerContent />
          </Dialog.Portal>
        ) : null}
      </AnimatePresence>
    </Dialog.Root>
  );
}
