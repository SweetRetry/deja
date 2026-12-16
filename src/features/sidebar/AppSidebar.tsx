import { useSession } from "@/app/store";
import { useVaultPath } from "@/app/selectors";
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarTrigger } from "@/components/ui/sidebar";
import { ClipboardOffer } from "@/features/import/ClipboardOffer";
import { KeyDialog } from "@/features/settings/KeyDialog";
import { SettingsDialog } from "@/features/settings/SettingsDialog";
import { inTauri } from "@/lib/bridge";
import { cn } from "@/lib/utils";
import { FolderNav } from "./FolderNav";
import { IndexStatus } from "./IndexStatus";
import { VaultMenu } from "./VaultMenu";

export function AppSidebar() {
  const path = useVaultPath();
  const loaded = useSession((s) => s.vault.library !== null);

  return (
    <Sidebar>
      <div
        data-tauri-drag-region
        className={cn("flex h-12 shrink-0 items-center justify-end px-2", inTauri && "pl-20")}
      >
        <SidebarTrigger aria-label="收起侧栏" />
      </div>

      {path ? (
        <>
          <SidebarHeader className="px-2 pt-0 pb-2">
            <VaultMenu root={path} />
          </SidebarHeader>

          <SidebarContent>
            {loaded ? <FolderNav key={path} /> : null}
          </SidebarContent>
          <ClipboardOffer />
          <KeyDialog />
        </>
      ) : (
        <SidebarContent />
      )}

      <SidebarFooter className="gap-1 px-3 pb-3">
        <div className="flex h-8 items-center gap-1 text-xs text-muted-foreground">
          <IndexStatus />
          <div className="ml-auto">{path ? <SettingsDialog /> : null}</div>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
