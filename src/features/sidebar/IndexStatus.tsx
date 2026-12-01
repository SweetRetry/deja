import { PauseIcon, PlayIcon } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { useShallow } from "zustand/react/shallow";
import { useSession } from "@/app/store";
import { Button } from "@/components/ui/button";
import { RollingNumber } from "@/components/ui/rolling-number";
import { StatusDot } from "@/components/ui/status-dot";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { askForKey } from "@/features/settings/KeyDialog";
import { setPaused } from "@/features/vault/commands";
import { cn } from "@/lib/utils";
import { indexStatus, type IndexStatus as Status } from "./index-status";

function useStatus() {
  const vault = useSession(
    useShallow((s) => ({
      phase: s.vault.phase,
      pausedFrom: s.vault.pausedFrom,
      progress: s.vault.progress,
      model: s.vault.model,
      settings: s.vault.settings,
    })),
  );
  return indexStatus(vault);
}

/** The stage's progress as a hairline under its label; it grows, it never jumps. */
function Bar({ status, count }: { status: Status; count: { done: number; total: number } }) {
  return (
    <span
      role="progressbar"
      aria-label={status.label}
      aria-valuemin={0}
      aria-valuemax={count.total}
      aria-valuenow={count.done}
      className="block h-0.5 overflow-hidden rounded-full bg-sidebar-accent"
    >
      <motion.span
        className={cn("block h-full origin-left rounded-full", status.tone === "warning" ? "bg-warning" : "bg-muted-foreground")}
        initial={false}
        animate={{ scaleX: count.done / count.total }}
        transition={{ duration: 0.4 }}
      />
    </span>
  );
}

/** The status part of the footer line; nothing while no folder is being worked on. */
export function IndexStatus() {
  const status = useStatus();
  if (!status) return null;

  const pauseLabel = status.paused ? "继续索引" : "暂停索引";
  const { hint, count } = status;
  // The bar and the label share the footer's 32px line, so it never changes height.
  const line = (
    <span className="flex items-baseline gap-2">
      <span className="min-w-0 flex-1 truncate">{status.label}</span>
      {count ? (
        <span className="shrink-0 text-subtle-foreground tabular-nums">
          <RollingNumber value={count.done} />/{count.total}
        </span>
      ) : null}
    </span>
  );
  const content = count ? (
    <span className="flex flex-col gap-1.5">
      {line}
      <Bar status={status} count={count} />
    </span>
  ) : (
    line
  );
  // What only the user can fix makes the label a button that asks for the key.
  const label = status.askKey ? (
    <button
      type="button"
      data-testid="index-status"
      onClick={askForKey}
      className="min-w-0 flex-1 text-left underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:underline"
    >
      {content}
    </button>
  ) : (
    <span className="min-w-0 flex-1" data-testid="index-status">
      {content}
    </span>
  );

  return (
    <>
      {count ? null : <StatusDot tone={status.tone} />}
      {hint ? (
        <Tooltip>
          <TooltipTrigger render={label} />
          <TooltipContent>{hint}</TooltipContent>
        </Tooltip>
      ) : (
        label
      )}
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
    </>
  );
}
