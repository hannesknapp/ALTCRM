import type { ComponentProps, ReactNode } from "react";
import { Dialog as D, Popover as P, DropdownMenu as M, Tooltip as T } from "radix-ui";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/* ---------- Dialog ---------- */

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

export function DialogContent({
  className,
  children,
  title,
  description,
  hideTitle,
  position = "center",
  ...props
}: ComponentProps<typeof D.Content> & { title: string; description?: string; hideTitle?: boolean; position?: "center" | "top" }) {
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-50 bg-overlay backdrop-blur-[2px] data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in" />
      <D.Content
        className={cn(
          "fixed left-1/2 z-50 w-[calc(100vw-24px)] max-w-lg -translate-x-1/2 rounded-2xl border border-line bg-panel shadow-lg outline-none data-[state=closed]:animate-pop-out data-[state=open]:animate-pop-in",
          position === "center" ? "top-[16vh] sm:top-[20vh]" : "top-[12vh]",
          className,
        )}
        {...props}
      >
        <D.Title className={hideTitle ? "sr-only" : "px-5 pt-5 text-[15px] font-semibold"}>{title}</D.Title>
        {description ? (
          <D.Description className={hideTitle ? "sr-only" : "px-5 pt-1 text-[13px] text-muted"}>{description}</D.Description>
        ) : (
          <D.Description className="sr-only">{title}</D.Description>
        )}
        {children}
      </D.Content>
    </D.Portal>
  );
}

/* ---------- Sheet: the side panel for task, deal and post details ---------- */

export function Sheet({ open, onOpenChange, title, children, width = 520 }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; children: ReactNode; width?: number }) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-overlay/40 data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in md:bg-transparent" />
        <D.Content
          style={{ maxWidth: width }}
          className="fixed inset-y-0 right-0 z-40 flex w-full flex-col border-l border-line bg-panel shadow-lg outline-none data-[state=closed]:animate-sheet-out data-[state=open]:animate-sheet-in md:inset-y-2 md:right-2 md:rounded-2xl md:border"
        >
          <D.Title className="sr-only">{title}</D.Title>
          <D.Description className="sr-only">{title}</D.Description>
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
export const SheetClose = D.Close;

/* ---------- Popover ---------- */

export const Popover = P.Root;
export const PopoverTrigger = P.Trigger;
export const PopoverAnchor = P.Anchor;
export function PopoverContent({ className, align = "start", sideOffset = 6, ...props }: ComponentProps<typeof P.Content>) {
  return (
    <P.Portal>
      <P.Content
        align={align}
        sideOffset={sideOffset}
        className={cn(
          "z-50 rounded-xl border border-line bg-panel p-1 text-[13px] shadow-lg outline-none data-[state=open]:animate-drop-in",
          className,
        )}
        {...props}
      />
    </P.Portal>
  );
}

/* ---------- Menu ---------- */

export const Menu = M.Root;
export const MenuTrigger = M.Trigger;
export function MenuContent({ className, align = "start", sideOffset = 6, ...props }: ComponentProps<typeof M.Content>) {
  return (
    <M.Portal>
      <M.Content
        align={align}
        sideOffset={sideOffset}
        className={cn("z-50 min-w-44 rounded-xl border border-line bg-panel p-1 text-[13px] shadow-lg outline-none data-[state=open]:animate-drop-in", className)}
        {...props}
      />
    </M.Portal>
  );
}
export function MenuItem({ className, danger, ...props }: ComponentProps<typeof M.Item> & { danger?: boolean }) {
  return (
    <M.Item
      className={cn(
        "flex h-8 cursor-default select-none items-center gap-2 rounded-lg px-2 outline-none data-[disabled]:opacity-40 data-[highlighted]:bg-hover [&_svg]:size-4 [&_svg]:text-muted",
        danger && "text-danger-ink [&_svg]:text-danger-ink",
        className,
      )}
      {...props}
    />
  );
}
export function MenuCheckItem({ checked, children, ...props }: ComponentProps<typeof M.Item> & { checked?: boolean }) {
  return (
    <MenuItem {...props}>
      <span className="flex flex-1 items-center gap-2">{children}</span>
      {checked ? <Check className="!text-fg" /> : <span className="size-4" />}
    </MenuItem>
  );
}
export const MenuSeparator = () => <M.Separator className="my-1 h-px bg-line" />;
export const MenuLabel = ({ children }: { children: ReactNode }) => <M.Label className="px-2 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-faint">{children}</M.Label>;

/* ---------- Tooltip ---------- */

export const TooltipProvider = T.Provider;
export function Tip({ content, children, side = "top" }: { content: ReactNode; children: ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  if (!content) return <>{children}</>;
  return (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content
          side={side}
          sideOffset={6}
          className="z-[60] max-w-64 rounded-md bg-fg px-2 py-1 text-[12px] font-medium text-bg shadow-md data-[state=delayed-open]:animate-fade-in"
        >
          {content}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}
