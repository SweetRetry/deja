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

export type FolderCount = { path: string; files: number };

export type Scope = {
  chosen: boolean;
  excluded: string[];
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
  remaining: number;
};

export type AppSettings = { semantic: boolean };

export type ModelFailure = "badKey" | "region" | "quota" | "unreachable" | "rejected";

export type ModelStatus = { key: string | null; failure: ModelFailure | null };

export type Sort = "name" | "modified" | "size" | "rating";

export type Ranking = "semantic" | "keyword";

export type Filter = {
  kinds: Kind[];
  minWidth: number;
  minRating: number;
  color: string;
  folder: string;
  direct: boolean;
  tag: string;
};

export type SearchScore = { rank: number; match: number | null };

export type SearchResponse = {
  entries: Entry[];
  scores: Record<string, SearchScore>;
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

export type DuplicateGroup = { paths: string[]; exact: boolean };

export type Moved = { from: string; to: string };

export type SimilarResponse = { results: { relPath: string }[] };

export type ImportItem = { url: string; name: string | null; source: string | null };

export type ClipboardPreview = { url: string; width: number | null; height: number | null };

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
