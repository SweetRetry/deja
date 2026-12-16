import type { Filter, Ranking, Sort } from "../../lib/types.ts";

export type SearchInputs = {
  root: string | null;
  query: string;
  filter: Filter;
  sort: Sort;
  ranking: Ranking;
  semantic: boolean;
  modelEpoch: number;
  revision: number;
};

export type SearchIntent = "quiet" | "typed" | "navigated";

export function classify(previous: SearchInputs | null, next: SearchInputs): SearchIntent {
  if (!previous || previous.root !== next.root) return "quiet";
  const sameQuery = Object.is(next.query, previous.query);
  const sameFilter = Object.is(next.filter, previous.filter);
  const sameOrder = Object.is(next.sort, previous.sort) && Object.is(next.ranking, previous.ranking);
  if (sameQuery && sameFilter && sameOrder) return "quiet";
  const where = (filter: SearchInputs["filter"]) => ({ ...filter, folder: "", direct: false });
  const onlyFolder =
    (next.filter.folder !== previous.filter.folder || next.filter.direct !== previous.filter.direct) &&
    JSON.stringify(where(next.filter)) === JSON.stringify(where(previous.filter));
  return sameQuery && sameOrder && onlyFolder ? "navigated" : "typed";
}
