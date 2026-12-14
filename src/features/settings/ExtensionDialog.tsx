import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { FolderOpenIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { StatusDot } from "@/components/ui/status-dot";
import { api } from "@/lib/bridge";
import { humanError } from "@/lib/errors";

type ExtensionStatus = {
  running: boolean;
  available: boolean;
  connected: boolean;
  lastSeen: number;
  installDir: string;
};

const POLL_MS = 1500;
const CHROME_EXTENSIONS_URL = "chrome://extensions";

function Step({
  number,
  title,
  description,
  children,
}: {
  number: number;
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex gap-3">
      <span
        aria-hidden
        className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-medium text-muted-foreground tabular-nums"
      >
        {number}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-col gap-0.5">
          <div className="text-sm font-medium text-foreground">{title}</div>
          <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>
        </div>
        {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
      </div>
    </li>
  );
}

/** Polls for as long as it is on screen, so the status line turns green the
 *  moment Chrome loads the extension. */
function useExtensionStatus() {
  const [status, setStatus] = useState<ExtensionStatus | null>(null);
  useEffect(() => {
    let active = true;
    const poll = () =>
      api.extensionStatus().then(
        (next) => active && setStatus(next),
        () => undefined,
      );
    void poll();
    const timer = window.setInterval(() => void poll(), POLL_MS);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);
  return status;
}

function statusLine(status: ExtensionStatus | null): { tone: "muted" | "warning" | "success"; label: string } {
  if (!status) return { tone: "muted", label: "正在检查本地服务…" };
  if (!status.running) return { tone: "warning", label: "本地端口 5178 被占用，请释放端口后重启 Déjà" };
  if (status.connected) return { tone: "success", label: "已连接 Chrome 插件，现在可以在网页上右键保存图片和视频" };
  return { tone: "muted", label: "等待 Chrome 插件连接…" };
}

/** The three install steps and a live connection line; the settings page shows
 *  it inline, onboarding wraps it in a dialog. */
export function ExtensionGuide() {
  const status = useExtensionStatus();
  const [busy, setBusy] = useState(false);
  const { tone, label } = statusLine(status);

  const openInFinder = async () => {
    setBusy(true);
    try {
      await api.revealExtension(true);
    } catch (problem) {
      toast.error(humanError(problem));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-muted-foreground">
        在 Pinterest、Dribbble 或任意网页上右键图片或视频，直接收进当前素材库，自动抓取高清原图和来源链接。
      </p>

      <ol className="flex flex-col gap-4">
        <Step
          number={1}
          title="打开 Chrome 扩展程序页"
          description="在 Chrome 地址栏打开 chrome://extensions，开启右上角「开发者模式」。"
        >
          <CopyButton text={CHROME_EXTENSIONS_URL}>拷贝地址</CopyButton>
        </Step>

        <Step
          number={2}
          title="拖入插件文件夹"
          description="打开访达后，把选中的 chrome-extension 文件夹直接拖进 Chrome 扩展程序页即可完成安装。"
        >
          <Button size="sm" disabled={busy || (status !== null && !status.available)} onClick={() => void openInFinder()}>
            <FolderOpenIcon aria-hidden />
            {busy ? "正在准备…" : "在访达中打开插件"}
          </Button>
          <CopyButton text={async () => (await api.revealExtension(false)).installDir}>拷贝路径</CopyButton>
        </Step>

        <Step
          number={3}
          title="右键收藏图片或视频"
          description="加载完成后插件会自动连上 Déjà。点 Chrome 工具栏图标可切换默认保存文件夹。"
        />
      </ol>

      <div className="flex items-center gap-2 rounded-md bg-surface-1 px-3 py-2.5 text-xs text-muted-foreground">
        <StatusDot tone={tone} />
        <span>{label}</span>
      </div>
    </div>
  );
}

export function ExtensionDialog({ trigger }: { trigger: React.ReactElement }) {
  const body = useRef<HTMLDivElement | null>(null);
  return (
    <Dialog>
      <DialogTrigger render={trigger} />
      <DialogContent data-testid="extension-dialog" initialFocus={body} className="max-w-md gap-0 p-0">
        <DialogHeader className="h-12 shrink-0 justify-center pr-12 pl-6">
          <DialogTitle>安装 Chrome 插件</DialogTitle>
        </DialogHeader>
        <div ref={body} tabIndex={-1} className="px-6 pt-1 pb-6 outline-none">
          <ExtensionGuide />
        </div>
      </DialogContent>
    </Dialog>
  );
}
