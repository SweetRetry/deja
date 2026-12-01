import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { DrawnCheck } from "@/components/ui/drawn-check"
import { api } from "@/lib/bridge"
import { humanError } from "@/lib/errors"
import { cn } from "@/lib/utils"

const COPIED_MS = 1600

/** Says "copied" in its own place for a moment instead of a toast; both labels
 *  share one grid cell, so the button keeps its width through the swap. */
function CopyButton({ text, children }: { text: string | (() => Promise<string>); children: React.ReactNode }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const copy = async () => {
    try {
      await api.copyText(typeof text === "string" ? text : await text())
    } catch (problem) {
      toast.error(humanError(problem))
      return
    }
    setCopied(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setCopied(false), COPIED_MS)
  }
  const face = "col-start-1 row-start-1 inline-flex items-center justify-center gap-1 transition-[opacity,transform] duration-200"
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
  )
}

export { CopyButton }
