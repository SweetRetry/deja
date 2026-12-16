import type {
  AppSettings,
  ModelFailure,
  ModelStatus,
  DuplicateGroup,
  Entry,
  EntryMeta,
  Filter,
  Moved,
  Ranking,
  SearchResponse,
  Sort,
  VaultView,
} from "../../lib/types.ts";

export type Progress = { indexed: number; embedded: number; total: number; remaining: number };

export type SessionEvent =
  | { type: "OPEN"; path: string }
  | { type: "OPENED"; view: VaultView }
  | { type: "OPEN_FAILED"; error: string }
  | { type: "CLOSE" }
  | { type: "SCOPED"; view: VaultView }
  | { type: "RESCANNED"; view: VaultView; select?: string }
  | { type: "SLICE"; progress: Progress; changed: boolean }
  | { type: "PAUSE" }
  | { type: "RESUME" }
  | { type: "MODEL_LOADED"; status: ModelStatus }
  | { type: "KEY_SET"; status: ModelStatus }
  | { type: "MODEL_READY" }
  | { type: "MODEL_FAILED"; failure: ModelFailure }
  | { type: "SETTINGS"; settings: AppSettings }
  | { type: "META_EDITED"; relPath: string; meta: EntryMeta }
  | { type: "META_SAVED"; entry: Entry }
  | { type: "META_FAILED"; relPath: string }
  | { type: "QUERY"; query: string }
  | { type: "FILTER"; filter: Filter }
  | { type: "SORT"; sort: Sort }
  | { type: "RANKING"; ranking: Ranking }
  | { type: "SEARCH_STARTED"; quiet: boolean }
  | { type: "RESULTS"; request: number; response: SearchResponse }
  | { type: "SEARCH_FAILED"; request: number }
  | { type: "SELECT"; relPath: string; reveal?: boolean }
  | { type: "PICK_TOGGLE"; relPath: string }
  | { type: "PICK"; relPaths: string[] }
  | { type: "ENTRIES_REMOVED"; relPaths: string[] }
  | { type: "ENTRIES_MOVED"; moved: Moved[] }
  | { type: "LOCATE"; relPath: string }
  | { type: "SIMILAR_REQUESTED"; source: string }
  | { type: "SIMILAR_RESULTS"; source: string; paths: string[] }
  | { type: "SIMILAR_FAILED"; source: string }
  | { type: "DUPLICATES_REQUESTED" }
  | { type: "DUPLICATES_RESULTS"; root: string; groups: DuplicateGroup[] }
  | { type: "DUPLICATES_FAILED" }
  | { type: "LENS_CLEARED" }
  | { type: "VIEWER"; open: boolean };
