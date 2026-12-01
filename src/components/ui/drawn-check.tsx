import { motion } from "motion/react"
import { cn } from "@/lib/utils"

/** A check that draws itself along its stroke when it turns on, so a
 *  confirmation lands where the action happened. */
function DrawnCheck({ shown = true, className }: { shown?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={cn("size-4 shrink-0", className)}>
      <motion.path
        d="M5 12.5l4.5 4.5L19 7.5"
        stroke="currentColor"
        strokeWidth={2.25}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: shown ? 1 : 0 }}
        transition={{ duration: 0.28, ease: "easeOut" }}
      />
    </svg>
  )
}

export { DrawnCheck }
