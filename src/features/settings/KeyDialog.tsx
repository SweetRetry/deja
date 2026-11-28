import { useEffect } from "react";
import { toast } from "sonner";
import { create } from "zustand";
import { ArrowSquareOutIcon } from "@phosphor-icons/react";
import { useSession } from "@/app/store";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { openKeyPage, saveSettings } from "@/features/vault/commands";
import type { VaultState } from "@/features/vault/machine";
import { KeyField } from "./KeyField";

/** `dismissed`: closed without a key; not asked again until the next launch. */
const usePrompt = create<{ open: boolean; dismissed: boolean }>(() => ({ open: false, dismissed: false }));

export const askForKey = () => usePrompt.setState({ open: true });

/** Only the user can fix these: semantic search is on, a folder is settled
 *  enough to look at, and there is no key or Gemini refused it. */
export function needsKey(vault: Pick<VaultState, "phase" | "settings" | "model" | "library">): boolean {
  if (!vault.settings?.semantic || !vault.library || vault.phase === "opening" || vault.phase === "scoping") return false;
  return vault.model.key === null || vault.model.health === "badKey";
}

/** Asks for the Gemini key the first time it is missing, instead of a standing
 *  warning. Closing it waits for the next launch; "暂不使用" turns semantic
 *  search off for good, which the settings can undo. */
export function KeyDialog() {
  const needed = useSession((s) => needsKey(s.vault));
  const settings = useSession((s) => s.vault.settings);
  const { open, dismissed } = usePrompt();

  useEffect(() => {
    if (needed && !dismissed) usePrompt.setState({ open: true });
    if (!needed) usePrompt.setState({ open: false });
  }, [needed, dismissed]);

  const close = () => usePrompt.setState({ open: false, dismissed: true });

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent data-testid="key-dialog" className="gap-0 p-0 sm:max-w-md">
        <DialogHeader className="px-6 pt-5 pb-4">
          <DialogTitle>开启按画面搜索</DialogTitle>
          <DialogDescription>
            用一句话描述画面就能找到图，比如「雨夜的霓虹街道」。Déjà 用 Google Gemini 理解画面，需要一个你自己的 API key，可以免费申请。
          </DialogDescription>
        </DialogHeader>

        <ol className="flex flex-col gap-4 px-6 pb-5 text-sm">
          <li className="flex flex-col gap-2">
            <span className="text-foreground">1. 在 Google AI Studio 登录，点「Create API key」并拷贝。</span>
            <Button variant="secondary" size="sm" className="self-start" onClick={openKeyPage}>
              去 AI Studio 申请
              <ArrowSquareOutIcon aria-hidden />
            </Button>
          </li>
          <li className="flex flex-col gap-2">
            <span className="text-foreground">2. 粘贴到这里，保存时会当场验证。</span>
            <KeyField
              autoFocus
              onStored={(working) => {
                if (working) toast.success("已开启按画面搜索，正在建立语义索引");
              }}
            />
          </li>
        </ol>

        <DialogFooter className="items-center border-t border-border px-6 py-4">
          <p className="mr-auto text-xs text-subtle-foreground">缩略图和搜索词会发给 Google。免费额度下，Google 可能用这些内容改进其产品。</p>
          {settings ? (
            <Button variant="ghost" size="sm" onClick={() => void saveSettings({ ...settings, semantic: false })}>
              暂不使用
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
