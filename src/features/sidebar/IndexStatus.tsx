import { PauseIcon, PlayIcon } from "@phosphor-icons/react";
import { useShallow } from "zustand/react/shallow";
import { useSession } from "@/app/store";
import { Button } from "@/components/ui/button";
import { RollingNumber } from "@/components/ui/rolling-number";
import { StatusDot } from "@/components/ui/status-dot";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { openSettings } from "@/features/settings/SettingsDialog";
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
  // A passing hint rides on the label, so the footer never changes height; only
  // what the user must fix in the settings gets its own line (IndexNotice).
  const hint = status.notice && !status.notice.settings ? status.notice.text : null;
  const label = (
    <span className="min-w-0 flex-1 truncate" data-testid="index-status">
      {status.label}
      {status.count ? (
        <>
          {" "}
          <RollingNumber value={status.count.done} />/{status.count.total}
        </>
      ) : null}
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

/** A missing or refused key, below the footer line, with the way to fix it. */
export function IndexNotice() {
  const notice = useStatus()?.notice;
  if (!notice?.settings) return null;
  return (
    <div className="flex flex-col items-start gap-1">
      <p className="text-xs text-muted-foreground">{notice.text}</p>
      <Button variant="ghost" size="sm" className="-ml-2" onClick={openSettings}>
        打开设置
      </Button>
    </div>
  );
}
