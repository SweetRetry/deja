import { session } from "@/app/store";
import { chosen } from "./browse";

const ENTRIES = "application/x-deja-entries";

export function dragEntries(data: DataTransfer, relPath: string) {
  const { browse } = session();
  const paths = browse.picked.includes(relPath) ? chosen(browse) : [relPath];
  data.setData(ENTRIES, JSON.stringify(paths));
  data.effectAllowed = "move";
}

export const carriesEntries = (data: DataTransfer) => data.types.includes(ENTRIES);

export function droppedEntries(data: DataTransfer): string[] {
  try {
    const paths: unknown = JSON.parse(data.getData(ENTRIES));
    return Array.isArray(paths) ? paths.filter((path) => typeof path === "string") : [];
  } catch {
    return [];
  }
}
