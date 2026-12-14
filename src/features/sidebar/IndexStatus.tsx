import { PauseIcon, PlayIcon } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useShallow } from "zustand/react/shallow";
import { useSession } from "@/app/store";
import { Button } from "@/components/ui/button";
import { RollingNumber } from "@/components/ui/rolling-number";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { askForKey } from "@/features/settings/KeyDialog";
import { setPaused } from "@/features/vault/commands";
import { cn } from "@/lib/utils";
import { indexStatus, type Tone } from "./index-status";

function useStatus() {
  const vault = useSession(
    useShallow((s) => ({
      phase: s.vault.phase,
      progress: s.vault.progress,
      model: s.vault.model,
      settings: s.vault.settings,
    })),
  );
  return indexStatus(vault);
}

const FILL: Record<Tone, string> = {
  muted: "bg-surface-3",
  warning: "bg-warning-soft",
  success: "bg-success/15",
};

const INK: Record<Tone, string> = {
  muted: "text-foreground",
  warning: "text-warning",
  success: "text-success",
};

/** How long "索引已完成" stays before the footer clears. Finished is not news;
 *  the capsule stays only while there is work to watch or a problem to fix. */
const DONE_LINGER_MS = 3000;

/** The status part of the footer line: a capsule that fills as the index
 *  is built, says it finished, then leaves; nothing while no folder is being worked on. */
export function IndexStatus() {
  const status = useStatus();
  const done = status?.tone === "success";
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    setSettled(false);
    if (!done) return;
    const timer = setTimeout(() => setSettled(true), DONE_LINGER_MS);
    return () => clearTimeout(timer);
  }, [done]);
  return (
    <AnimatePresence initial={false}>
      {status && !settled ? (
        <motion.div key="status" exit={{ opacity: 0 }} className="flex min-w-0 flex-1 items-center gap-1">
          <StatusLine status={status} />
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

function StatusLine({ status }: { status: NonNullable<ReturnType<typeof useStatus>> }) {

  const pauseLabel = status.paused ? "继续索引" : "暂停索引";
  const { hint, progress, tone } = status;
  const capsule = cn(
    "relative isolate flex h-7 min-w-0 flex-1 items-center gap-2 overflow-hidden rounded-md bg-sidebar-accent/60 px-2.5 text-left",
    status.askKey && "outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring",
  );
  const content = (
    <>
      {progress === null ? null : (
        <motion.span
          role="progressbar"
          aria-label={status.label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.floor(progress * 100)}
          className={cn("absolute inset-0 -z-1 origin-left transition-colors", FILL[tone])}
          initial={false}
          animate={{ scaleX: progress }}
          transition={{ duration: 0.4 }}
        />
      )}
      <span className={cn("min-w-0 flex-1 truncate transition-colors", INK[tone])}>{status.label}</span>
      {progress === null ? null : (
        <span className="shrink-0 text-muted-foreground tabular-nums">
          {tone === "success" ? (
            `${status.total} 项`
          ) : (
            <>
              <RollingNumber value={Math.floor(progress * 100)} />%
            </>
          )}
        </span>
      )}
    </>
  );
  // What only the user can fix makes the capsule a button that asks for the key.
  const label = status.askKey ? (
    <button type="button" data-testid="index-status" onClick={askForKey} className={capsule}>
      {content}
    </button>
  ) : (
    <span data-testid="index-status" className={capsule}>
      {content}
    </span>
  );

  return (
    <>
      {hint ? (
        <Tooltip>
          <TooltipTrigger render={label} />
          <TooltipContent>{hint}</TooltipContent>
        </Tooltip>
      ) : (
        label
      )}
      {tone === "success" ? null : (
        <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={pauseLabel}
              disabled={!status.pausable}
              onClick={() => setPaused(!status.paused)}
            />
          }
        >
          {status.paused ? <PlayIcon aria-hidden /> : <PauseIcon aria-hidden />}
        </TooltipTrigger>
        <TooltipContent>{pauseLabel}</TooltipContent>
        </Tooltip>
      )}
    </>
  );
}
