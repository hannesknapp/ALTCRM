import { forwardRef, useLayoutEffect, useRef, type InputHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export const inputClass =
  "w-full rounded-lg border border-line bg-panel px-2.5 text-[13px] text-fg shadow-sm outline-none transition-[border,box-shadow] duration-150 placeholder:text-faint hover:border-line-strong focus:border-line-strong focus:ring-3 focus:ring-[color-mix(in_oklab,var(--fg)_8%,transparent)] dark:focus:ring-[color-mix(in_oklab,var(--accent)_18%,transparent)]";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn(inputClass, "h-8", className)} {...props} />
));
Input.displayName = "Input";

/** Grows with its content. */
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { minRows?: number }>(
  ({ className, minRows = 3, value, ...props }, ref) => {
    const inner = useRef<HTMLTextAreaElement | null>(null);
    useLayoutEffect(() => {
      const el = inner.current;
      if (!el) return;
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight + 2}px`;
    }, [value]);
    return (
      <textarea
        ref={(el) => {
          inner.current = el;
          if (typeof ref === "function") ref(el);
          else if (ref) ref.current = el;
        }}
        rows={minRows}
        value={value}
        className={cn(inputClass, "resize-none py-2 leading-relaxed", className)}
        {...props}
      />
    );
  },
);
Textarea.displayName = "Textarea";

/** Borderless field that looks like text until you focus it. */
export const InlineInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn("w-full rounded-md bg-transparent px-1 -mx-1 outline-none transition-colors placeholder:text-faint hover:bg-hover focus:bg-hover", className)}
    {...props}
  />
));
InlineInput.displayName = "InlineInput";
