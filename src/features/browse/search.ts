import { toast } from "sonner";
import { RANKING_KEY, SORT_KEY, dispatch, session, watch, type Session } from "@/app/store";
import { api } from "@/lib/bridge";
import { humanError } from "@/lib/errors";
import { writeStored } from "@/lib/storage";
import { semanticOn } from "@/features/vault/machine";
import { searchFilter } from "./filter";
import { classify, type SearchInputs } from "./search-intent";

const DEBOUNCE = 160;

async function search(quiet: boolean) {
  dispatch({ type: "SEARCH_STARTED", quiet });
  const { request, query, filter, sort, ranking } = session().browse;
  try {
    const response = await api.search(query, searchFilter(query, filter), sort, ranking === "semantic");
    dispatch({ type: "RESULTS", request, response });
    if (response.modelError) dispatch({ type: "MODEL_FAILED", failure: response.modelError });
    else if (response.semantic) dispatch({ type: "MODEL_READY" });
  } catch (problem) {
    dispatch({ type: "SEARCH_FAILED", request });
    if (session().browse.request === request) toast.error(humanError(problem), { id: "search" });
  }
}

const COPIES_DEBOUNCE = 1000;

function countCopies(): () => void {
  return watch(
    (s) => [s.vault.library?.root ?? null, s.vault.revision] as const,
    ([root]) => {
      if (!root) return;
      const timer = setTimeout(() => {
        api
          .duplicates()
          .then(({ groups }) => dispatch({ type: "DUPLICATES_RESULTS", root, groups }))
          .catch(() => undefined);
      }, COPIES_DEBOUNCE);
      return () => clearTimeout(timer);
    },
  );
}

const selectInputs = (s: Session) =>
  [
    s.vault.library?.root ?? null,
    s.browse.query,
    s.browse.filter,
    s.browse.sort,
    s.browse.ranking,
    semanticOn(s.vault),
    s.vault.modelEpoch,
    s.vault.revision,
  ] as const;

const inputsOf = ([root, query, filter, sort, ranking, semantic, modelEpoch, revision]: ReturnType<
  typeof selectInputs
>): SearchInputs => ({ root, query, filter, sort, ranking, semantic, modelEpoch, revision });

export function startSearch(): () => void {
  const stopSearch = watch(
    selectInputs,
    (next, previous) => {
      if (!next[0]) return;
      const intent = classify(previous && inputsOf(previous), inputsOf(next));
      if (intent === "navigated") {
        void search(true);
        return;
      }
      const timer = setTimeout(() => void search(intent === "quiet"), DEBOUNCE);
      return () => clearTimeout(timer);
    },
  );
  const stopPersist = watch(
    (s) => [s.browse.sort, s.browse.ranking] as const,
    ([sort, ranking]) => {
      writeStored(SORT_KEY, sort);
      writeStored(RANKING_KEY, ranking);
    },
  );
  const stopCopies = countCopies();
  return () => {
    stopSearch();
    stopPersist();
    stopCopies();
  };
}
