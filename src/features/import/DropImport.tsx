import { useEffect, useRef, useState } from "react";
import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { isTyping } from "@/lib/use-hotkey";
import { cn } from "@/lib/utils";
import { useDropTarget } from "@/app/selectors";
import { importDrop } from "./commands";
import { mayCarryImage, readTransfer } from "./drop";
import { report } from "./report";

export function DropImport() {
  const target = useDropTarget();
  const [hover, setHover] = useState(false);
  const internal = useRef(false);
  const latest = useRef(target);
  latest.current = target;
  const open = target !== null;

  useEffect(() => {
    if (!open) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const end = () => {
      clearTimeout(timer);
      setHover(false);
    };
    const start = () => {
      internal.current = true;
    };
    const stop = () => {
      internal.current = false;
    };
    const accepts = (event: DragEvent): event is DragEvent & { dataTransfer: DataTransfer } =>
      !internal.current && event.dataTransfer !== null && mayCarryImage(event.dataTransfer.types);
    const over = (event: DragEvent) => {
      if (!accepts(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      setHover(true);
      clearTimeout(timer);
      timer = setTimeout(end, 150);
    };
    const drop = (event: DragEvent) => {
      if (!accepts(event)) return;
      event.preventDefault();
      end();
      void readTransfer(event.dataTransfer).then((items) => report(importDrop(items), items.length, latest.current));
    };
    const paste = (event: ClipboardEvent) => {
      const data = event.clipboardData;
      if (!data || isTyping(event.target) || !mayCarryImage(data.types)) return;
      event.preventDefault();
      void readTransfer(data).then((items) => {
        if (items.length > 0) report(importDrop(items), items.length, latest.current);
      });
    };
    window.addEventListener("dragstart", start);
    window.addEventListener("dragend", stop);
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    window.addEventListener("paste", paste);
    return () => {
      end();
      window.removeEventListener("dragstart", start);
      window.removeEventListener("dragend", stop);
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
      window.removeEventListener("paste", paste);
    };
  }, [open]);

  return (
    <div
      aria-hidden={!hover}
      data-testid="drop-overlay"
      data-state={hover ? "open" : "closed"}
      className={cn(
        "pointer-events-none fixed inset-0 z-50 flex flex-col items-center justify-center gap-2 bg-background/80 backdrop-blur-md transition-opacity duration-150",
        hover ? "opacity-100" : "opacity-0",
      )}
    >
      <DownloadSimpleIcon aria-hidden className="size-8 text-muted-foreground" />
      <p className="text-sm font-medium">松开以导入到「{target}」</p>
    </div>
  );
}
