import { useEffect, useRef, useState } from "react";
import { session, useSession } from "@/app/store";
import { DrawnCheck } from "@/components/ui/drawn-check";
import { Textarea } from "@/components/ui/textarea";
import { editMeta } from "./commands";

const DEBOUNCE_MS = 700;
const SAVED_MS = 1600;

type Phase = "clean" | "typing" | "written";

/** The site a file came from; the full address stays in the tooltip. */
function hostOf(source: string): string {
  try {
    return new URL(source).hostname || source;
  } catch {
    return source;
  }
}

/** One instance per file: the parent keys it by relPath, so the draft starts
 *  from the stored note and a pending draft is flushed when the file changes. */
export function NoteField({ relPath }: { relPath: string }) {
  const stored = useSession((s) => s.vault.library?.byPath[relPath]?.note ?? "");
  const source = useSession((s) => s.vault.library?.byPath[relPath]?.source);
  const saving = useSession((s) => relPath in s.vault.saving);
  const [draft, setDraft] = useState(stored);
  const [phase, setPhase] = useState<Phase>("clean");
  const latest = useRef(draft);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const flush = () => {
    clearTimeout(timer.current);
    timer.current = undefined;
    if (latest.current === session().vault.library?.byPath[relPath]?.note) return;
    void editMeta(relPath, { note: latest.current });
    setPhase("written");
  };
  const flushOnExit = useRef(flush);
  flushOnExit.current = flush;

  // A note typed within the debounce window would be lost on a file switch or unmount.
  useEffect(() => () => flushOnExit.current(), []);

  const saved = phase === "written" && !saving;
  useEffect(() => {
    if (!saved) return;
    const quiet = setTimeout(() => setPhase("clean"), SAVED_MS);
    return () => clearTimeout(quiet);
  }, [saved]);

  return (
    <section className="flex flex-col gap-2">
      <Textarea
        value={draft}
        onChange={(event) => {
          latest.current = event.target.value;
          setDraft(event.target.value);
          setPhase("typing");
          clearTimeout(timer.current);
          timer.current = setTimeout(flush, DEBOUNCE_MS);
        }}
        onBlur={flush}
        placeholder="添加备注"
        aria-label="备注"
        className="-mx-2 min-h-9 w-auto resize-none border-transparent bg-transparent px-2 py-1.5 text-muted-foreground hover:bg-surface-1 focus-visible:border-input focus-visible:bg-muted focus-visible:text-foreground md:text-sm"
      />
      <div className="flex h-4 items-center justify-between gap-2">
        {source ? (
          <p className="truncate text-xs text-subtle-foreground" title={source}>
            来源 {hostOf(source)}
          </p>
        ) : (
          <span />
        )}
        <span role="status" className="flex items-center text-primary">
          {saved ? (
            <>
              <DrawnCheck className="size-3.5" />
              <span className="sr-only">已保存</span>
            </>
          ) : null}
        </span>
      </div>
    </section>
  );
}
