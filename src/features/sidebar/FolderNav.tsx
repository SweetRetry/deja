import { useEffect, useMemo, useRef, useState } from "react";
import { CopyIcon, DotsThreeIcon, FolderSimplePlusIcon, ImagesIcon, TrayIcon } from "@phosphor-icons/react";
import { useSession } from "@/app/store";
import { createFolder, filterWall, findDuplicates, moveEntries } from "@/features/browse/commands";
import { carriesEntries, droppedEntries } from "@/features/browse/drag";
import { UNFILED } from "@/features/browse/filter";
import { setPreferences, usePreferences } from "@/features/settings/preferences";
import { Button } from "@/components/ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { Input } from "@/components/ui/input";
import { RollingNumber } from "@/components/ui/rolling-number";
import { cn } from "@/lib/utils";
import { folderRows, gutter as gutterOf, INDENT, openAncestors, visibleFolders } from "./folder-tree";
import { TreeToggle } from "./TreeToggle";

/** `quiet` keeps a folder's count out of sight until its row is pointed at or
 *  focused, so a long tree reads as names, not a column of numbers. */
function Count({ value, quiet = false }: { value: number; quiet?: boolean }) {
  return (
    <span
      className={cn(
        "ml-auto shrink-0 text-xs text-subtle-foreground",
        quiet &&
          "opacity-0 transition-opacity group-focus-within/menu-item:opacity-100 group-hover/menu-item:opacity-100",
      )}
    >
      <RollingNumber value={value} />
    </span>
  );
}

/** Where a new folder's name is typed, in the row it will take: Enter makes
 *  it, Esc or leaving it empty takes the row back. A refused name keeps the
 *  row so it can be fixed. */
function NewFolderRow({ parent, inset, onDone }: { parent: string; inset: number; onDone: () => void }) {
  const [name, setName] = useState("");
  // Set while a name is on its way and once the row is done, so the blur that
  // follows an Enter or an Esc does not send it again.
  const settled = useRef(false);
  const finish = () => {
    settled.current = true;
    onDone();
  };
  const submit = async () => {
    if (settled.current) return;
    if (!name.trim()) return finish();
    settled.current = true;
    if (await createFolder(parent, name)) onDone();
    else settled.current = false;
  };
  return (
    <SidebarMenuItem>
      <div className="flex h-9 items-center gap-2.5 pr-2" style={{ paddingLeft: inset }}>
        <Input
          autoFocus
          aria-label="新文件夹名称"
          placeholder="未命名文件夹"
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) void submit();
            if (event.key === "Escape") finish();
          }}
          onBlur={() => void submit()}
          className="h-7 px-2"
        />
      </div>
    </SidebarMenuItem>
  );
}

function FolderActions({ onCreate }: { onCreate: () => void }) {
  const showEmpty = usePreferences((p) => p.showEmptyFolders);
  return (
    <div className="ml-auto flex items-center">
      <Button variant="ghost" size="icon-sm" aria-label="新建文件夹" title="新建文件夹" onClick={onCreate}>
        <FolderSimplePlusIcon aria-hidden />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="文件夹选项" />}>
          <DotsThreeIcon aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuCheckboxItem
            checked={showEmpty}
            onCheckedChange={(checked) => setPreferences({ showEmptyFolders: checked })}
          >
            显示空文件夹
          </DropdownMenuCheckboxItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** How long a dragged file rests on a shut folder before it opens. */
const DRAG_OPEN_DELAY = 600;

/** A row that takes files dragged from the wall and moves them into `rel`. `dragover` repeats
 *  while the pointer is held, so hover is "a dragover in the last 150 ms"
 *  instead of counting enter and leave pairs, which child elements unbalance. */
function FolderButton({
  rel,
  name,
  icon,
  active,
  inset,
  count,
  quiet = false,
  onOpen,
  onHover,
}: {
  rel: string;
  name: string;
  icon?: React.ReactNode;
  active: boolean;
  inset?: number;
  count: number;
  quiet?: boolean;
  onOpen: () => void;
  onHover?: () => void;
}) {
  const [over, setOver] = useState(false);
  const idle = useRef<number | undefined>(undefined);
  const opening = useRef<number | undefined>(undefined);
  const end = () => {
    window.clearTimeout(idle.current);
    window.clearTimeout(opening.current);
    opening.current = undefined;
    setOver(false);
  };
  useEffect(() => end, []);
  return (
    <SidebarMenuButton
      isActive={active}
      onClick={onOpen}
      onDragOver={(event) => {
        if (!carriesEntries(event.dataTransfer)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        setOver(true);
        window.clearTimeout(idle.current);
        idle.current = window.setTimeout(end, 150);
        if (onHover) opening.current ??= window.setTimeout(onHover, DRAG_OPEN_DELAY);
      }}
      onDrop={(event) => {
        if (!carriesEntries(event.dataTransfer)) return;
        event.preventDefault();
        end();
        void moveEntries(droppedEntries(event.dataTransfer), rel);
      }}
      data-drop-target={over ? "true" : undefined}
      className={over ? "bg-sidebar-accent ring-1 ring-sidebar-ring" : undefined}
      style={{ paddingLeft: inset }}
      // The tooltip only shows while the sidebar is collapsed; a cut-off name still reads in full.
      title={name}
    >
      {icon}
      <span className="truncate">{name}</span>
      <Count value={count} quiet={quiet && !active} />
    </SidebarMenuButton>
  );
}

export function FolderNav() {
  const folders = useSession((s) => s.vault.library?.folders);
  const counts = useSession((s) => s.vault.library?.counts);
  const lens = useSession((s) => s.browse.lens?.kind ?? null);
  // Every file in a group, as the duplicates view shows them; nothing until compared.
  const copies = useSession((s) => s.browse.copies?.reduce((sum, group) => sum + group.paths.length, 0) ?? null);
  const unfiled = useSession((s) => s.vault.library?.unfiled ?? 0);
  // A folder row is only active while the wall shows that folder, subfolders included.
  const active = useSession((s) => (s.browse.lens || s.browse.filter.direct ? null : s.browse.filter.folder));
  const unfiledActive = useSession((s) => !s.browse.lens && s.browse.filter.direct && s.browse.filter.folder === "");
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const [shown, setShown] = useState(active);
  if (shown !== active) {
    setShown(active);
    if (active !== null) setToggled((state) => openAncestors(state, active));
  }
  const showEmpty = usePreferences((p) => p.showEmptyFolders);
  // The folder a new one goes in, while its name is being typed.
  const [creating, setCreating] = useState<string | null>(null);
  const listed = useMemo(
    () => visibleFolders(folders ?? [], counts ?? {}, showEmpty, active),
    [folders, counts, showEmpty, active],
  );
  const rows = useMemo(() => folderRows(listed, toggled), [listed, toggled]);
  const gutter = gutterOf(rows);
  /** The header button makes a top-level folder; a row's menu makes one inside it. */
  const startCreating = (parent: string) => {
    if (parent) setToggled((state) => ({ ...openAncestors(state, parent), [parent]: true }));
    setCreating(parent);
  };
  const newRow = (parent: string) =>
    creating === parent ? (
      <NewFolderRow
        key={`new:${parent}`}
        parent={parent}
        inset={8 + gutter + (parent ? parent.split("/").length : 0) * INDENT}
        onDone={() => setCreating(null)}
      />
    ) : null;

  return (
    <>
      <SidebarGroup>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton isActive={active === ""} onClick={() => filterWall({ folder: "", direct: false })}>
              <ImagesIcon aria-hidden />
              <span className="truncate">全部素材</span>
              <Count value={counts?.[""] ?? 0} />
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton isActive={lens === "duplicates"} onClick={() => void findDuplicates()}>
              <CopyIcon aria-hidden />
              <span className="truncate">重复素材</span>
              {copies ? <Count value={copies} /> : null}
            </SidebarMenuButton>
          </SidebarMenuItem>
          {/* Files dropped at the root are in no folder, so only 全部素材 would
              list them. Nothing to show when every file is filed. */}
          {unfiled > 0 || unfiledActive ? (
            <SidebarMenuItem>
              <FolderButton
                rel=""
                name={UNFILED}
                icon={<TrayIcon aria-hidden />}
                active={unfiledActive}
                count={unfiled}
                onOpen={() => filterWall({ folder: "", direct: true })}
              />
            </SidebarMenuItem>
          ) : null}
        </SidebarMenu>
      </SidebarGroup>

      <SidebarGroup>
        <SidebarGroupLabel className="pr-0">
          文件夹
          <FolderActions onCreate={() => startCreating("")} />
        </SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarMenu>
            {newRow("")}
            {rows.map((row) => [
              <SidebarMenuItem key={row.rel}>
                <ContextMenu>
                  <ContextMenuTrigger className="block">
                    <FolderButton
                      rel={row.rel}
                      name={row.name}
                      active={active === row.rel}
                      inset={8 + gutter + row.depth * INDENT}
                      count={counts?.[row.rel] ?? 0}
                      quiet
                      onOpen={() => filterWall({ folder: row.rel, direct: false })}
                      onHover={() => setToggled((state) => (row.hasChildren && !row.expanded ? { ...state, [row.rel]: true } : state))}
                    />
                  </ContextMenuTrigger>
                  {/* Focus stays with the name field the item opens, not back on the row. */}
                  <ContextMenuContent finalFocus={false}>
                    <ContextMenuItem onClick={() => startCreating(row.rel)}>新建子文件夹</ContextMenuItem>
                  </ContextMenuContent>
                </ContextMenu>
                {/* After the row in the DOM, so the row stays the first button for this folder. */}
                {row.hasChildren ? (
                  <TreeToggle
                    row={row}
                    onToggle={() => setToggled((state) => ({ ...state, [row.rel]: !row.expanded }))}
                    className="top-2 ring-sidebar-ring outline-hidden hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                  />
                ) : null}
              </SidebarMenuItem>,
              newRow(row.rel),
            ])}
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    </>
  );
}
