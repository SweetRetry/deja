import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { inTauri } from "@/lib/bridge";
import { cn } from "@/lib/utils";

export function CollapsedTrigger() {
  const { open } = useSidebar();
  if (open) return null;
  return (
    <div className={cn("flex shrink-0 items-center", inTauri && "pl-14")}>
      <SidebarTrigger aria-label="展开侧栏" />
    </div>
  );
}
