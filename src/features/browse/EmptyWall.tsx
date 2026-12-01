import { useSession } from "@/app/store";
import { Button } from "@/components/ui/button";
import { clearFilters, setQuery } from "./commands";
import { emptyState } from "./empty-state";

/** Fills the wall's area and clears the 48px header floating over it. */
export function EmptyWall() {
  const query = useSession((s) => s.browse.query);
  const filter = useSession((s) => s.browse.filter);
  const lens = useSession((s) => s.browse.lens?.kind ?? null);
  const { title, action } = emptyState({ query, filter, lens });

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 px-6 pt-12 pb-8 text-center">
      <p className="max-w-sm text-sm font-medium text-foreground">{title}</p>
      {action === "clear-search" ? (
        <Button variant="secondary" onClick={() => setQuery("")}>
          清除搜索
        </Button>
      ) : action === "clear-filters" ? (
        <Button variant="secondary" onClick={clearFilters}>
          重置筛选
        </Button>
      ) : action === "clear-both" ? (
        <Button
          variant="secondary"
          onClick={() => {
            setQuery("");
            clearFilters();
          }}
        >
          清除搜索与筛选
        </Button>
      ) : null}
    </div>
  );
}
