import type {
  AppSettings,
  DuplicateGroup,
  Entry,
  EntryMeta,
  Filter,
  ClipboardPreview,
  ImportItem,
  ImportResponse,
  IndexProgress,
  ModelStatus,
  Moved,
  SearchResponse,
  SimilarResponse,
  Sort,
  VaultView,
} from "./types";

import { convertFileSrc, invoke } from "@tauri-apps/api/core";

export const inTauri =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in (window as unknown as Record<string, unknown>);

async function call<T>(name: string, args: unknown = {}): Promise<T> {
  if (inTauri) {
    return invoke<T>("command", { name, args });
  }
  const response = await fetch(`/api/${name}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  if (!response.ok) {
    throw new Error(`${name} failed with ${response.status}`);
  }
  const payload = (await response.json()) as { ok: boolean; data?: T; error?: string };
  if (!payload.ok) {
    throw new Error(payload.error ?? `${name} failed`);
  }
  return payload.data as T;
}

export const api = {
  openVault: (path: string, sort: Sort) => call<VaultView>("open_vault", { path, sort }),
  search: (query: string, filter: Filter, sort: Sort, semantic: boolean) =>
    call<SearchResponse>("search", {
      query,
      filter,
      sort,
      semantic,
    }),
  saveMeta: (relPath: string, meta: EntryMeta) => call<Entry>("save_meta", { relPath, meta }),
  indexSlice: (batch: number) => call<IndexProgress>("index_slice", { batch }),
  refresh: () => call<VaultView>("refresh"),
  importItems: (folder: string, items: ImportItem[]) => call<ImportResponse>("import", { folder, items }),
  /** The clipboard's change count while it holds a picture, else null. */
  clipboardImage: () => call<{ change: number | null }>("clipboard_image"),
  clipboardPreview: () => call<ClipboardPreview>("clipboard_preview"),
  importClipboard: (folder: string) => call<ImportResponse>("import_clipboard", { folder }),
  undoImport: (relPaths: string[]) =>
    call<{ removed: string[]; error: string | null; view: VaultView }>("undo_import", { relPaths }),
  setScope: (excluded: string[]) => call<VaultView>("set_scope", { excluded }),
  takeDirty: () => call<{ dirty: boolean }>("take_dirty"),
  settings: () => call<AppSettings>("settings"),
  saveSettings: (settings: AppSettings) => call<AppSettings>("save_settings", { settings }),
  modelStatus: () => call<ModelStatus>("model_status"),
  /** Stores the key in the keychain and tries it once; an empty key forgets it. */
  setKey: (key: string) => call<ModelStatus>("set_key", { key }),
  openKeyPage: () => call<{ opened: string }>("open_key_page"),
  similar: (relPath: string, limit = 24) => call<SimilarResponse>("similar", { relPath, limit }),
  entry: (relPath: string) => call<Entry>("entry", { relPath }),
  reveal: (relPath: string) => call<{ revealed: boolean }>("reveal", { relPath }),
  /** `path` puts the absolute paths on the clipboard, `file` the files as Finder's ⌘C does. */
  copy: (relPaths: string[], as: "path" | "file") => call<{ copied: number }>("copy_entries", { relPaths, as }),
  copyText: (text: string) => call<{ copied: boolean }>("copy_text", { text }),
  mcpStatus: () => call<{ running: boolean; url: string }>("mcp_status"),
  extensionStatus: () =>
    call<{
      running: boolean;
      available: boolean;
      connected: boolean;
      lastSeen: number;
      installDir: string;
    }>("extension_status"),
  revealExtension: (open = true) =>
    call<{ installDir: string; revealed: boolean }>("reveal_extension", { open }),
  /** One request for every file; `trashed` lists the ones that left the vault. */
  trash: (relPaths: string[]) =>
    call<{ trashed: string[]; error: string | null; view: VaultView }>("trash_entries", { relPaths }),
  /** `moved` lists the files that went; `error` is set when some did not. */
  move: (relPaths: string[], folder: string) =>
    call<{ moved: Moved[]; error: string | null; view: VaultView }>("move_entries", { relPaths, folder }),
  createFolder: (parent: string, name: string) =>
    call<{ folder: string; view: VaultView }>("create_folder", { parent, name }),
  duplicates: () => call<{ groups: DuplicateGroup[] }>("duplicates"),
  selfcheck: () =>
    call<{ enabled: boolean; vault: string | null; out: string | null }>("selfcheck_requested"),
  selfcheckReport: (report: unknown) => call<{ written: string }>("selfcheck_report", { report }),
};

/** A thumbnail is a cache file in the app's data dir; the browser build has no
 *  file access, so it reads the demo vault from the web root instead. */
export function thumbUrl(entry: Entry): string {
  if (!inTauri) {
    return `/vault/${entry.relPath.split("/").map(encodeURIComponent).join("/")}`;
  }
  return entry.thumbPath ? convertFileSrc(entry.thumbPath) : "";
}

/** The original file, for the viewer and for video playback. */
export function fileUrl(root: string, entry: Entry): string {
  const absolute = `${root}/${entry.relPath}`;
  return inTauri ? convertFileSrc(absolute) : `/vault/${entry.relPath.split("/").map(encodeURIComponent).join("/")}`;
}
