export type ColorShare = { hex: string; share: number };

export type EntryMeta = {
  tags: string[];
  rating: number;
  note: string;
  source: string | null;
};

export type Kind = "image" | "video";

export type Entry = EntryMeta & {
  relPath: string;
  name: string;
  ext: string;
  kind: Kind;
  sizeBytes: number;
  modified: number;
  width: number | null;
  height: number | null;
  colors: ColorShare[];
  thumbPath: string | null;
  indexed: boolean;
  embedded: boolean;
};

/** One folder on disk and the images and videos under it, at any depth. */
export type FolderCount = { path: string; files: number };

/**
 * Which parts of a vault are indexed. Excluding a folder leaves its whole
 * subtree out; folders that appear later are in. `chosen` is false until the
 * user has picked once for this vault, and nothing is indexed before that.
 */
export type Scope = {
  chosen: boolean;
  excluded: string[];
  /** Every folder found on disk, excluded ones included, "" being the vault root. */
  tree: FolderCount[];
};

export type VaultView = {
  root: string;
  scope: Scope;
  folders: string[];
  entries: Entry[];
  indexed: number;
  embedded: number;
  total: number;
  /** Files still to derive. Not `total - indexed`: a cached result from an
   *  older analysis, or for a file changed since, counts as indexed but is owed. */
  remaining: number;
};

/** App-wide choices, in settings.json under the app's data dir (settings.rs). */
export type AppSettings = { semantic: boolean };

/** Why Gemini gave no vectors (model.rs Failure). Each holds calls back for a while. */
export type ModelFailure = "badKey" | "region" | "quota" | "unreachable" | "rejected";

/** The stored key's last four characters, null when none is stored, and the failure still holding calls back. */
export type ModelStatus = { key: string | null; failure: ModelFailure | null };

export type Sort = "name" | "modified" | "size" | "rating";

/** How a query is ranked: by picture content, or by names, tags and notes only. */
export type Ranking = "semantic" | "keyword";

export type Filter = {
  kinds: Kind[];
  minWidth: number;
  minRating: number;
  color: string;
  folder: string;
  /** The wall is `folder`'s own page: its subfolders as cards over the files
   *  directly in it; "" is the vault root's page. A search or a narrowing filter
   *  on the page reaches into the subfolders (see `searchFilter`). */
  direct: boolean;
  tag: string;
};

/** Position in the result list, and the text→image match (0–100) when the model scored it. */
export type SearchScore = { rank: number; match: number | null };

export type SearchResponse = {
  entries: Entry[];
  scores: Record<string, SearchScore>;
  /** Files each COLOR_PRESETS swatch would leave, given the other filters. */
  colorCounts: number[];
  semantic: boolean;
  modelError: ModelFailure | null;
  tookMs: number;
};

export type IndexProgress = {
  indexed: number;
  embedded: number;
  total: number;
  remaining: number;
  derived: number;
  embeddedNow: number;
  modelError: ModelFailure | null;
};

/** Copies of one picture, the one to keep first. `exact` when every copy has the same bytes. */
export type DuplicateGroup = { paths: string[]; exact: boolean };

export type Moved = { from: string; to: string };

export type SimilarResponse = { results: { relPath: string }[] };

/** One dropped item: a `data:` URL for bytes the page read, or the image's web address. */
export type ImportItem = { url: string; name: string | null; source: string | null };

/** A small png of the clipboard's picture, as a data URL, and its pixel size. */
export type ClipboardPreview = { url: string; width: number | null; height: number | null };

/** `warning` is set when the files landed but their notes could not be written. */
export type ImportResponse = { imported: string[]; warning: string | null; view: VaultView };

export const emptyFilter: Filter = {
  kinds: [],
  minWidth: 0,
  minRating: 0,
  color: "",
  folder: "",
  direct: false,
  tag: "",
};

/**
 * Built in OKLCH: three neutrals by lightness, brown (a dark orange), and eight
 * hues. The backend names every palette colour by its nearest swatch, so each
 * hue and shade lands on some swatch (color::Family). Each swatch must name
 * itself; color::tests::every_swatch_names_itself holds that.
 */
export const COLOR_PRESETS: { hex: string; label: string }[] = [
  { hex: "#1b1b1b", label: "黑" },
  { hex: "#717171", label: "灰" },
  { hex: "#e8e8e8", label: "白" },
  { hex: "#774826", label: "棕" },
  { hex: "#d33b36", label: "红" },
  { hex: "#e87f25", label: "橙" },
  { hex: "#f0cf4c", label: "黄" },
  { hex: "#4f9b3e", label: "绿" },
  { hex: "#2bb3b9", label: "青" },
  { hex: "#3065be", label: "蓝" },
  { hex: "#7d4dad", label: "紫" },
  { hex: "#e694bb", label: "粉" },
];
