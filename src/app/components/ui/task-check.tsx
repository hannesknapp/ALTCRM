import { motion, AnimatePresence } from "motion/react";
import { cn } from "@/lib/utils";

/** The task checkbox. Lime fill and a drawn check: small, quick, satisfying. */
export function TaskCheck({ done, onToggle, high, size = 18, className }: { done: boolean; onToggle: () => void; high?: boolean; size?: number; className?: string }) {
  return (
    <button
      role="checkbox"
      aria-checked={done}
      aria-label={done ? "Mark as not done" : "Mark as done"}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      onKeyDown={(e) => e.stopPropagation()}
      style={{ width: size, height: size }}
      className={cn(
        "group/check relative inline-flex shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors duration-150",
        done ? "border-transparent" : high ? "border-danger/70 hover:border-danger" : "border-line-strong hover:border-muted",
        className,
      )}
    >
      <AnimatePresence initial={false}>
        {done ? (
          <motion.span
            key="fill"
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.6, opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="absolute -inset-[1.5px] rounded-full bg-accent"
          />
        ) : null}
      </AnimatePresence>
      <svg viewBox="0 0 16 16" className={cn("relative size-full", done ? "text-accent-fg" : "text-faint opacity-0 group-hover/check:opacity-100")}>
        <motion.path
          d="M4.6 8.3 7 10.6l4.6-5"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.9}
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={false}
          animate={{ pathLength: done ? 1 : 0.999 }}
          transition={{ duration: 0.22, delay: done ? 0.06 : 0, ease: "easeOut" }}
        />
      </svg>
    </button>
  );
}
