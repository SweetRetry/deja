import { useState } from "react";
import { useSession } from "@/app/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { setKey } from "@/features/vault/commands";
import type { Model } from "@/features/vault/machine";
import { MODEL_FAILURE_TEXT } from "@/lib/errors";
import { cn } from "@/lib/utils";

export function keyStatus(model: Model, checking: boolean): string {
  if (checking) return "正在向 Gemini 验证…";
  if (!model.key) return "key 存在本机钥匙串里，界面只显示末四位。";
  if (model.health === "ready") return `可用。尾号 ${model.key}，存在本机钥匙串里。`;
  if (model.health === "unknown") return `尾号 ${model.key}，存在本机钥匙串里。`;
  return MODEL_FAILURE_TEXT[model.health];
}

/** Paste, save, and hear back from Gemini at once. The stored key never comes
 *  back to the page; only its last four characters do. With a key stored and
 *  nothing typed, the button forgets it. */
export function KeyField({
  className,
  autoFocus,
  onStored,
}: {
  className?: string;
  autoFocus?: boolean;
  onStored?: (working: boolean) => void;
}) {
  const model = useSession((s) => s.vault.model);
  const [draft, setDraft] = useState("");
  const [checking, setChecking] = useState(false);
  const replacing = draft.trim().length > 0;
  const store = async () => {
    setChecking(true);
    const status = await setKey(replacing ? draft : "");
    setChecking(false);
    setDraft("");
    if (status) onStored?.(Boolean(status.key) && !status.failure);
  };
  const failed = model.health !== "ready" && model.health !== "unknown" && !checking;
  return (
    <form
      className={cn("flex flex-col gap-1.5", className)}
      onSubmit={(event) => {
        event.preventDefault();
        void store();
      }}
    >
      <div className="flex items-center gap-2">
        <Input
          type="password"
          aria-label="Gemini API key"
          aria-invalid={failed || undefined}
          autoComplete="off"
          spellCheck={false}
          autoFocus={autoFocus}
          placeholder={model.key ? `已保存，尾号 ${model.key}` : "粘贴 API key"}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        {replacing || !model.key ? (
          <Button type="submit" variant="secondary" size="sm" disabled={!replacing || checking}>
            保存
          </Button>
        ) : (
          <Button type="submit" variant="ghost" size="sm" disabled={checking}>
            移除
          </Button>
        )}
      </div>
      <p className={cn("text-xs", failed ? "text-destructive" : "text-subtle-foreground")}>{keyStatus(model, checking)}</p>
    </form>
  );
}
