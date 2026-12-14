import { useMemo, useRef, useState } from "react";
import { CopyIcon, DotsThreeIcon, FolderSimplePlusIcon, ImagesIcon } from "@phosphor-icons/react";
import { useSession } from "@/app/store";
import { createFolder, filterWall, findDuplicates } from "@/features/browse/commands";
import { useFolderDrop } from "@/features/browse/use-folder-drop";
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

/** A tree row: opens the folder's page, and takes files dragged from the wall.
 *  A drag resting on a shut row opens it. */
function FolderButton({
  rel,
  name,
  active,
  inset,
  count,
  onOpen,
  onRest,
}: {
  rel: string;
  name: string;
  active: boolean;
  inset: number;
  count: number;
  onOpen: () => void;
  onRest: () => void;
}) {
  const { over, dropProps } = useFolderDrop(rel, onRest);
  return (
    <SidebarMenuButton
      isActive={active}
      onClick={onOpen}
      {...dropProps}
      className={over ? "bg-sidebar-accent ring-1 ring-sidebar-ring" : undefined}
      style={{ paddingLeft: inset }}
      // The tooltip only shows while the sidebar is collapsed; a cut-off name still reads in full.
      title={name}
    >
      <span className="truncate">{name}</span>
      <Count value={count} quiet={!active} />
    </SidebarMenuButton>
  );
}

/** The group's title is the vault root's page: every top folder as a card,
 *  over the files at the root. Files dropped on it move to the root. */
function RootButton({ active }: { active: boolean }) {
  const { over, dropProps } = useFolderDrop("");
  return (
    <button
      type="button"
      aria-current={active ? "page" : undefined}
      onClick={() => filterWall({ folder: "", direct: true })}
      {...dropProps}
      className={cn(
        "-ml-2 flex h-8 flex-1 items-center rounded-md px-2 text-left ring-sidebar-ring outline-hidden transition-colors hover:text-sidebar-accent-foreground focus-visible:ring-2",
        active && "text-sidebar-accent-foreground",
        over && "bg-sidebar-accent ring-1",
      )}
    >
      文件夹
    </button>
  );
}

export function FolderNav() {
  const folders = useSession((s) => s.vault.library?.folders);
  const counts = useSession((s) => s.vault.library?.counts);
  const lens = useSession((s) => s.browse.lens?.kind ?? null);
  // Every file in a group, as the duplicates view shows them; nothing until compared.
  const copies = useSession((s) => s.browse.copies?.reduce((sum, group) => sum + group.paths.length, 0) ?? null);
  const everything = useSession((s) => !s.browse.lens && !s.browse.filter.direct && s.browse.filter.folder === "");
  // The folder whose page the wall shows; a search on the page stays in it.
  const active = useSession((s) => (s.browse.lens || !s.browse.filter.direct ? null : s.browse.filter.folder));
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
            <SidebarMenuButton isActive={everything} onClick={() => filterWall({ folder: "", direct: false })}>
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
        </SidebarMenu>
      </SidebarGroup>

      <SidebarGroup>
        <SidebarGroupLabel className="pr-0">
          <RootButton active={active === ""} />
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
                      onOpen={() => filterWall({ folder: row.rel, direct: true })}
                      onRest={() => setToggled((state) => (row.hasChildren && !row.expanded ? { ...state, [row.rel]: true } : state))}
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
