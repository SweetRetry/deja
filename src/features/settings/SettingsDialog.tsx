import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { toast } from "sonner";
import { GearSixIcon } from "@phosphor-icons/react";
import { useSession } from "@/app/store";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Slider } from "@/components/ui/slider";
import { openKeyPage, saveSettings, setKey } from "@/features/vault/commands";
import type { Model } from "@/features/vault/machine";
import { api } from "@/lib/bridge";
import { MODEL_FAILURE_TEXT, humanError } from "@/lib/errors";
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
      <Row label="空文件夹" hint="不含图片或视频的文件夹是否列在侧栏中。正在查看的文件夹始终列出。">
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
      <Row label="最低匹配度" hint="只作用于按画面内容排序的结果，0 为不限。">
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
      <Row
        label="低于匹配度的结果"
        hint={below === "dim" ? "仍留在结果中，以浅色显示。" : "不出现在结果中，预览也会跳过。"}
      >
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

function keyHint(model: Model, checking: boolean): string {
  if (checking) return "正在向 Gemini 验证…";
  if (!model.key) return "在 Google AI Studio 免费申请一个 key，粘贴到这里。key 存在本机钥匙串里。";
  if (model.health === "ready") return `可用。尾号 ${model.key}，存在本机钥匙串里。`;
  if (model.health === "unknown") return `尾号 ${model.key}，存在本机钥匙串里。`;
  return MODEL_FAILURE_TEXT[model.health];
}

/** Paste, save, and hear back from Gemini at once. The stored key never comes
 *  back to the page; only its last four characters do. */
function KeyRow() {
  const model = useSession((s) => s.vault.model);
  const [draft, setDraft] = useState("");
  const [checking, setChecking] = useState(false);
  const store = async (key: string) => {
    setChecking(true);
    await setKey(key);
    setChecking(false);
    setDraft("");
  };
  const replacing = draft.trim().length > 0;
  return (
    <Row
      label="Gemini API key"
      hint={
        <span className="flex items-center gap-2">
          {keyHint(model, checking)}
          {!model.key || model.health === "badKey" ? (
            <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={openKeyPage}>
              去 AI Studio 申请
            </Button>
          ) : null}
        </span>
      }
    >
      <form
        className="flex w-64 items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void store(replacing ? draft : "");
        }}
      >
        <Input
          type="password"
          aria-label="Gemini API key"
          autoComplete="off"
          spellCheck={false}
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
      </form>
    </Row>
  );
}

function SemanticSection({ settings }: { settings: AppSettings }) {
  return (
    <Section title="语义搜索">
      <Row
        label="按画面内容搜索"
        hint={
          settings.semantic
            ? "缩略图和搜索词会发给 Google Gemini 生成向量。免费额度下，Google 可能用这些内容改进其产品。"
            : "已关闭。不调用 Gemini，搜索仅匹配文件名、标签与备注。"
        }
      >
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

async function copyText(text: string, done: string) {
  try {
    await api.copyText(text);
    toast.success(done);
  } catch (problem) {
    toast.error(humanError(problem));
  }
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
        hint={
          settings.mcp
            ? `本机的 Agent 可以搜索当前文件夹、查看素材，修改标签、评分和备注。不能删除或移动文件。地址 ${url ?? ""}`
            : "开启后，Claude Code、Cursor 等本机 Agent 可以通过 MCP 搜索这个文件夹。仅限本机连接。"
        }
      >
        <Segmented
          label="允许本机 Agent 访问"
          options={SEMANTIC}
          value={settings.mcp}
          onChange={(mcp) => saveSettings({ ...settings, mcp })}
        />
      </Row>
      {settings.mcp && command ? (
        <Row label="添加到 Claude Code" hint={command}>
          <Button variant="secondary" size="sm" onClick={() => void copyText(command, "已拷贝命令")}>
            拷贝命令
          </Button>
        </Row>
      ) : null}
    </Section>
  );
}

const useOpen = create<{ open: boolean }>(() => ({ open: false }));
const setOpen = (open: boolean) => useOpen.setState({ open });
export const openSettings = () => setOpen(true);

/** Set-and-forget decisions: how the window looks, and whether pictures go to
 *  Gemini. Every change applies at once. */
export function SettingsDialog() {
  const open = useOpen((s) => s.open);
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
