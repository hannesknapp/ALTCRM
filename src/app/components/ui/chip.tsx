import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** Filter chip. Filled when active. Works as a Combo or Popover trigger. */
export const Chip = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean; icon?: ReactNode; caret?: boolean }>(
  ({ active, icon, caret, children, className, ...rest }, ref) => (
    <button
      ref={ref}
      type="button"
      {...rest}
      className={cn(
        "inline-flex h-7 max-w-[200px] shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[12.5px] font-medium transition-colors duration-150 [&_svg]:size-3.5 [&_svg]:shrink-0",
        active ? "border-transparent bg-fg text-bg" : "border-line text-fg-2 hover:border-line-strong hover:bg-hover",
        className,
      )}
    >
      {icon}
      <span className="truncate">{children}</span>
      {caret ? <ChevronDown className="-mr-0.5 opacity-60" /> : null}
    </button>
  ),
);
Chip.displayName = "Chip";
