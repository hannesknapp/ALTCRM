import type { ReactNode } from "react";
import { Sparkles } from "lucide-react";
import type { Member } from "@shared/types";
import { cn, initials } from "@/lib/utils";
import { Tip } from "./overlay";

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded border border-line bg-subtle px-1 font-sans text-[10.5px] font-medium text-muted",
        className,
      )}
    >
      {children}
    </kbd>
  );
}

export function Avatar({ member, size = 20, className, ring }: { member: Pick<Member, "name" | "color" | "avatarUrl"> | null | undefined; size?: number; className?: string; ring?: boolean }) {
  const style = { width: size, height: size, fontSize: Math.max(8, Math.round(size * 0.42)) };
  if (!member)
    return <span style={style} className={cn("inline-flex shrink-0 items-center justify-center rounded-full border border-dashed border-line-strong", className)} />;
  if (member.avatarUrl)
    return <img src={member.avatarUrl} alt={member.name} style={style} className={cn("shrink-0 rounded-full object-cover", ring && "ring-2 ring-panel", className)} />;
  return (
    <span
      style={{ ...style, background: member.color }}
      className={cn("inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold leading-none text-[#0c0d0a]", ring && "ring-2 ring-panel", className)}
    >
      {initials(member.name)}
    </span>
  );
}

export function MemberAvatar({ member, size = 20, tip = true, className }: { member: Member | null | undefined; size?: number; tip?: boolean; className?: string }) {
  const el = <Avatar member={member} size={size} className={className} />;
  return tip ? <Tip content={member?.name ?? "Unassigned"}>{<span className="inline-flex">{el}</span>}</Tip> : el;
}

export function ClaudeMark({ size = 20 }: { size?: number }) {
  return (
    <span style={{ width: size, height: size }} className="inline-flex shrink-0 items-center justify-center rounded-full bg-[#d97757] text-white">
      <Sparkles style={{ width: size * 0.58, height: size * 0.58 }} />
    </span>
  );
}

export function AvatarStack({ members, size = 22, max = 4 }: { members: Member[]; size?: number; max?: number }) {
  return (
    <div className="flex -space-x-1.5">
      {members.slice(0, max).map((m) => (
        <Tip key={m.id} content={m.name}>
          <span className="inline-flex">
            <Avatar member={m} size={size} ring />
          </span>
        </Tip>
      ))}
    </div>
  );
}

const PILL_TONES = {
  neutral: "bg-subtle text-fg-2",
  accent: "bg-accent-soft text-accent-ink",
  danger: "bg-danger-soft text-danger-ink",
  warn: "bg-warn-soft text-warn-ink",
  ok: "bg-ok-soft text-ok",
  outline: "border border-line text-muted",
} as const;

export function Pill({ children, tone = "neutral", className }: { children: ReactNode; tone?: keyof typeof PILL_TONES; className?: string }) {
  return (
    <span className={cn("inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 text-[11.5px] font-medium [&_svg]:size-3", PILL_TONES[tone], className)}>
      {children}
    </span>
  );
}

export function Segmented<T extends string>({ value, onChange, options, className, size = "sm" }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; className?: string; size?: "sm" | "xs" }) {
  return (
    <div role="tablist" className={cn("inline-flex rounded-lg bg-subtle p-0.5", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md font-medium text-muted transition-[background,color,box-shadow] duration-150 hover:text-fg [&_svg]:size-3.5",
            size === "sm" ? "h-6 px-2.5 text-[12.5px]" : "h-5 px-2 text-[11.5px]",
            value === o.value && "bg-panel text-fg shadow-sm",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function EmptyState({ icon, title, action, className }: { icon?: ReactNode; title: string; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-3 px-6 py-10 text-center", className)}>
      {icon ? <div className="flex size-9 items-center justify-center rounded-xl bg-subtle text-muted [&_svg]:size-4.5">{icon}</div> : null}
      <p className="max-w-xs text-[13px] text-muted">{title}</p>
      {action}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span className={cn("inline-block size-4 animate-spin rounded-full border-2 border-line-strong border-t-fg", className)} />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-subtle", className)} />;
}

export function SectionTitle({ children, count, right, tone, className }: { children: ReactNode; count?: number; right?: ReactNode; tone?: "danger"; className?: string }) {
  return (
    <div className={cn("flex h-8 items-center gap-2 px-1", className)}>
      {tone === "danger" ? <span className="size-1.5 rounded-full bg-danger" /> : null}
      <h3 className={cn("text-[12px] font-semibold uppercase tracking-[0.06em] text-muted", tone === "danger" && "text-danger-ink")}>{children}</h3>
      {count !== undefined ? <span className="tnum text-[12px] text-faint">{count}</span> : null}
      <div className="ml-auto">{right}</div>
    </div>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn("rounded-2xl border border-line bg-panel shadow-sm", className)}>{children}</section>;
}
