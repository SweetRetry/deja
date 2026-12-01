import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { GearSixIcon } from "@phosphor-icons/react";
import { useSession } from "@/app/store";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Segmented } from "@/components/ui/segmented";
import { Slider } from "@/components/ui/slider";
import { openKeyPage, saveSettings } from "@/features/vault/commands";
import { KeyField } from "./KeyField";
import { DrawnCheck } from "@/components/ui/drawn-check";
import { cn } from "@/lib/utils";
import { api } from "@/lib/bridge";
import { humanError } from "@/lib/errors";
import { useHotkey } from "@/lib/use-hotkey";
import type { AppSettings } from "@/lib/types";
import {
  setPreferences,
  usePreferences,
  type BelowMatch,
  type Layout,
  type Theme,
  type ThumbSize,
} from "./preferences";

const THEMES: { label: string; value: Theme }[] = [
  { label: "跟随系统", value: "system" },
  { label: "浅色", value: "light" },
  { label: "深色", value: "dark" },
];

const LAYOUTS: { label: string; value: Layout }[] = [
  { label: "瀑布流", value: "masonry" },
  { label: "网格", value: "grid" },
];

const SIZES: { label: string; value: ThumbSize }[] = [
  { label: "小", value: "small" },
  { label: "中", value: "medium" },
  { label: "大", value: "large" },
];

const NAMES = [
  { label: "隐藏", value: false },
  { label: "显示", value: true },
];

const SEMANTIC = [
  { label: "开启", value: true },
  { label: "关闭", value: false },
];

const BELOW: { label: string; value: BelowMatch }[] = [
  { label: "置暗", value: "dim" },
  { label: "隐藏", value: "hide" },
];

/** A label on the left and its control on the right; the hint, when there is
 *  one, runs under both so a long sentence never squeezes the control. */
function Row({ label, hint, children }: { label: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 py-2">
      <div className="flex min-h-8 items-center justify-between gap-6">
        <span className="text-sm text-foreground">{label}</span>
        {children}
      </div>
      {hint ? <div className="text-xs text-subtle-foreground">{hint}</div> : null}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col">
      <h2 className="pb-1 text-xs font-medium text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
}

function AppearanceSection() {
  const theme = usePreferences((p) => p.theme);
  const layout = usePreferences((p) => p.layout);
  const size = usePreferences((p) => p.size);
  const showNames = usePreferences((p) => p.showNames);
  const showEmptyFolders = usePreferences((p) => p.showEmptyFolders);
  return (
    <Section title="外观">
      <Row label="主题">
        <Segmented label="主题" options={THEMES} value={theme} onChange={(next) => setPreferences({ theme: next })} />
      </Row>
      <Row label="布局">
        <Segmented label="布局" options={LAYOUTS} value={layout} onChange={(next) => setPreferences({ layout: next })} />
      </Row>
      <Row label="缩略图">
        <Segmented label="缩略图" options={SIZES} value={size} onChange={(next) => setPreferences({ size: next })} />
      </Row>
      <Row label="文件名">
        <Segmented
          label="文件名"
          options={NAMES}
          value={showNames}
          onChange={(next) => setPreferences({ showNames: next })}
        />
      </Row>
      <Row label="空文件夹">
        <Segmented
          label="空文件夹"
          options={NAMES}
          value={showEmptyFolders}
          onChange={(next) => setPreferences({ showEmptyFolders: next })}
        />
      </Row>
    </Section>
  );
}

/** Matches the "匹配 N%" each result shows, so the number means the same in both places. */
function MatchRows() {
  const minMatch = usePreferences((p) => p.minMatch);
  const below = usePreferences((p) => p.belowMatch);
  return (
    <>
      <Row label="最低匹配度">
        <div className="flex w-56 items-center gap-3">
          <Slider
            aria-label="最低匹配度"
            min={0}
            max={100}
            step={5}
            value={minMatch}
            // The wall follows the drag; only the release is written to disk.
            onValueChange={(value) => setPreferences({ minMatch: value }, false)}
            onValueCommitted={(value) => setPreferences({ minMatch: value })}
          />
          <span className="w-10 shrink-0 text-right text-sm text-muted-foreground tabular-nums">
            {minMatch === 0 ? "不限" : `${minMatch}%`}
          </span>
        </div>
      </Row>
      <Row label="低于匹配度的结果">
        <Segmented
          label="低于匹配度的结果"
          options={BELOW}
          value={below}
          onChange={(next) => setPreferences({ belowMatch: next })}
        />
      </Row>
    </>
  );
}

function KeyRow() {
  const missing = useSession((s) => !s.vault.model.key || s.vault.model.health === "badKey");
  return (
    <div className="flex flex-col gap-2 py-2">
      <div className="flex min-h-8 items-center justify-between gap-6">
        <span className="text-sm text-foreground">Gemini API key</span>
        {missing ? (
          <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={openKeyPage}>
            去 AI Studio 申请
          </Button>
        ) : null}
      </div>
      <KeyField />
    </div>
  );
}

function SemanticSection({ settings }: { settings: AppSettings }) {
  return (
    <Section title="语义搜索">
      <Row label="按画面内容搜索" hint={settings.semantic ? "缩略图和搜索词会发给 Google。" : undefined}>
        <Segmented
          label="按画面内容搜索"
          options={SEMANTIC}
          value={settings.semantic}
          onChange={(semantic) => saveSettings({ ...settings, semantic })}
        />
      </Row>
      {settings.semantic ? <KeyRow /> : null}
      {settings.semantic ? <MatchRows /> : null}
    </Section>
  );
}

/** The address the backend listens on; asked once, since it never changes while the app runs. */
function useMcpUrl() {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    api.mcpStatus().then(({ url }) => setUrl(url), () => undefined);
  }, []);
  return url;
}

const COPIED_MS = 1600;

/** Says "copied" in its own place for a moment instead of a toast; both labels
 *  share one grid cell, so the button keeps its width through the swap. */
function CopyButton({ text, children }: { text: string; children: React.ReactNode }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const copy = async () => {
    try {
      await api.copyText(text);
    } catch (problem) {
      toast.error(humanError(problem));
      return;
    }
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), COPIED_MS);
  };
  const face = "col-start-1 row-start-1 inline-flex items-center justify-center gap-1 transition-[opacity,transform] duration-200";
  return (
    <Button variant="secondary" size="sm" onClick={() => void copy()}>
      <span className="grid">
        <span aria-hidden={copied} className={cn(face, copied && "-translate-y-1 opacity-0 motion-reduce:translate-y-0")}>
          {children}
        </span>
        <span aria-hidden={!copied} className={cn(face, "text-primary", !copied && "translate-y-1 opacity-0 motion-reduce:translate-y-0")}>
          <DrawnCheck shown={copied} className="size-3.5" />
          已拷贝
        </span>
      </span>
    </Button>
  );
}

/** Lets an agent on this Mac (Claude Code, Cursor) search and tag the open
 *  folder. Off until asked for: it is a port any local program can reach. */
function McpSection({ settings }: { settings: AppSettings }) {
  const url = useMcpUrl();
  const command = url ? `claude mcp add --transport http deja ${url}` : null;
  return (
    <Section title="MCP">
      <Row
        label="允许本机 Agent 访问"
        hint={settings.mcp ? "Agent 不能删除或移动文件。" : undefined}
      >
        <Segmented
          label="允许本机 Agent 访问"
          options={SEMANTIC}
          value={settings.mcp}
          onChange={(mcp) => saveSettings({ ...settings, mcp })}
        />
      </Row>
      {settings.mcp && command ? (
        <Row label="添加到 Claude Code">
          <CopyButton text={command}>拷贝命令</CopyButton>
        </Row>
      ) : null}
    </Section>
  );
}

/** Set-and-forget decisions: how the window looks, and whether pictures go to
 *  Gemini. Every change applies at once. */
export function SettingsDialog() {
  const [open, setOpen] = useState(false);
  // Null until the backend answers; the sections that need it wait.
  const settings = useSession((s) => s.vault.settings);
  // Focus lands on the body, not on the first switch, so opening draws no ring
  // and the arrow keys scroll a body that overflows a short window.
  const body = useRef<HTMLDivElement | null>(null);
  useHotkey("mod+,", () => setOpen(true), { whileTyping: true });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" size="icon-sm" aria-label="设置" />}>
        <GearSixIcon aria-hidden />
      </DialogTrigger>
      <DialogContent data-testid="settings" initialFocus={body} className="gap-0 p-0">
        <DialogHeader className="h-12 shrink-0 justify-center pr-12 pl-6">
          <DialogTitle>设置</DialogTitle>
        </DialogHeader>
        <div ref={body} tabIndex={-1} className="flex min-h-0 flex-col gap-5 overflow-y-auto px-6 pt-1 pb-5 outline-none">
          <AppearanceSection />
          {settings ? <SemanticSection settings={settings} /> : null}
          {settings ? <McpSection settings={settings} /> : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
