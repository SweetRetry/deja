import { PauseIcon, PlayIcon } from "@phosphor-icons/react";
import { useShallow } from "zustand/react/shallow";
import { useSession } from "@/app/store";
import { Button } from "@/components/ui/button";
import { RollingNumber } from "@/components/ui/rolling-number";
import { StatusDot } from "@/components/ui/status-dot";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { askForKey } from "@/features/settings/KeyDialog";
import { setPaused } from "@/features/vault/commands";
import { indexStatus } from "./index-status";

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

/** The status part of the footer line; nothing while no folder is being worked on. */
export function IndexStatus() {
  const status = useStatus();
  if (!status) return null;

  const pauseLabel = status.paused ? "继续索引" : "暂停索引";
  // The hint rides on the label, so the footer never changes height. What only
  // the user can fix makes the label a button that asks for the key.
  const { hint } = status;
  const content = (
    <>
      {status.label}
      {status.count ? (
        <>
          {" "}
          <RollingNumber value={status.count.done} />/{status.count.total}
        </>
      ) : null}
    </>
  );
  const label = status.askKey ? (
    <button
      type="button"
      data-testid="index-status"
      onClick={askForKey}
      className="min-w-0 flex-1 truncate text-left underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:underline"
    >
      {content}
    </button>
  ) : (
    <span className="min-w-0 flex-1 truncate" data-testid="index-status">
      {content}
    </span>
  );

  return (
    <>
      <StatusDot tone={status.tone} />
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

