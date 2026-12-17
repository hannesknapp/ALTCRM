import { forwardRef, type ReactNode, type ButtonHTMLAttributes } from "react";
import { Briefcase, Building2, Calendar, Flag, LayoutGrid, Repeat, UserRound } from "lucide-react";
import { toast } from "sonner";
import { describeRecurrence } from "@shared/dates";
import { cn, dueLabel, isOverdue } from "@/lib/utils";
import { useActiveMembers, useCompanies, useCompanyActions, useDeals, useMembers, useProjects } from "@/lib/queries";
import { Combo } from "./ui/combo";
import { DatePicker } from "./ui/date-picker";
import { Avatar } from "./ui/misc";

/** A compact chip-like trigger used for every property (owner, due, company...). */
export const FieldButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { icon?: ReactNode; placeholder?: string; tone?: "danger" | "accent" }>(
  ({ icon, children, placeholder, tone, className, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      className={cn(
        "inline-flex h-7 max-w-full items-center gap-1.5 rounded-lg px-2 text-[13px] text-fg-2 transition-colors hover:bg-hover hover:text-fg [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-muted",
        !children && "text-faint",
        tone === "danger" && "text-danger-ink [&_svg]:text-danger-ink",
        className,
      )}
      {...props}
    >
      {icon}
      <span className="truncate">{children ?? placeholder}</span>
    </button>
  ),
);
FieldButton.displayName = "FieldButton";

export function PropRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-8 items-center gap-2">
      <span className="w-24 shrink-0 text-[12.5px] text-muted">{label}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function MemberField({ value, onChange, placeholder = "Unassigned", compact }: { value: string | null; onChange: (v: string | null) => void; placeholder?: string; compact?: boolean }) {
  const members = useActiveMembers();
  const all = useMembers();
  const m = all.find((x) => x.id === value);
  return (
    <Combo
      value={value}
      onChange={onChange}
      emptyLabel="Unassigned"
      options={members.map((x) => ({ value: x.id, label: x.name, icon: <Avatar member={x} size={16} />, keywords: [x.email] }))}
    >
      <FieldButton icon={m ? <Avatar member={m} size={16} /> : <UserRound />} placeholder={placeholder}>
        {m ? (compact ? m.name.split(" ")[0] : m.name) : undefined}
      </FieldButton>
    </Combo>
  );
}

export function DateField({ value, onChange, placeholder = "No date", overdueTone = true, icon }: { value: string | null; onChange: (v: string | null) => void; placeholder?: string; overdueTone?: boolean; icon?: ReactNode }) {
  return (
    <DatePicker value={value} onChange={onChange}>
      <FieldButton icon={icon ?? <Calendar />} placeholder={placeholder} tone={overdueTone && isOverdue(value) ? "danger" : undefined}>
        {value ? dueLabel(value) : undefined}
      </FieldButton>
    </DatePicker>
  );
}

export function CompanyField({ value, onChange, placeholder = "No company" }: { value: string | null; onChange: (v: string | null) => void; placeholder?: string }) {
  const companies = useCompanies().data ?? [];
  const { create } = useCompanyActions();
  const c = companies.find((x) => x.id === value);
  return (
    <Combo
      value={value}
      onChange={onChange}
      emptyLabel="No company"
      placeholder="Search companies..."
      options={companies.map((x) => ({ value: x.id, label: x.name, hint: x.status === "active client" ? "client" : undefined, icon: <Building2 className="text-muted" /> }))}
      onCreate={(name) =>
        create.mutate(
          { name },
          {
            onSuccess: (co) => {
              onChange(co.id);
              toast.success(`Added ${co.name}`);
            },
          },
        )
      }
    >
      <FieldButton icon={<Building2 />} placeholder={placeholder}>
        {c?.name}
      </FieldButton>
    </Combo>
  );
}

export function DealField({ value, onChange, companyId }: { value: string | null; onChange: (v: string | null) => void; companyId?: string | null }) {
  const deals = (useDeals().data ?? []).filter((d) => !companyId || d.companyId === companyId || d.id === value);
  const companies = useCompanies().data ?? [];
  const d = deals.find((x) => x.id === value);
  return (
    <Combo
      value={value}
      onChange={onChange}
      emptyLabel="No deal"
      placeholder="Search deals..."
      options={deals.map((x) => ({ value: x.id, label: x.title, hint: companies.find((c) => c.id === x.companyId)?.name, icon: <LayoutGrid className="text-muted" /> }))}
    >
      <FieldButton icon={<LayoutGrid />} placeholder="No deal">
        {d?.title}
      </FieldButton>
    </Combo>
  );
}

export function ProjectField({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const projects = useProjects().data ?? [];
  const p = projects.find((x) => x.id === value);
  return (
    <Combo
      value={value}
      onChange={onChange}
      emptyLabel="No project"
      placeholder="Search projects..."
      options={projects.map((x) => ({ value: x.id, label: x.name, icon: <Briefcase className="text-muted" /> }))}
    >
      <FieldButton icon={<Briefcase />} placeholder="No project">
        {p?.name}
      </FieldButton>
    </Combo>
  );
}

export function PriorityField({ value, onChange }: { value: "normal" | "high"; onChange: (v: "normal" | "high") => void }) {
  return (
    <FieldButton
      icon={<Flag className={value === "high" ? "!text-danger-ink" : undefined} />}
      tone={value === "high" ? "danger" : undefined}
      onClick={() => onChange(value === "high" ? "normal" : "high")}
    >
      {value === "high" ? "High priority" : "Normal"}
    </FieldButton>
  );
}

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function RecurrenceField({ value, onChange, dueDate }: { value: string | null; onChange: (v: string | null) => void; dueDate: string | null }) {
  const wd = dueDate ? ((new Date(`${dueDate}T12:00:00Z`).getUTCDay() + 6) % 7) + 1 : 1;
  const dom = dueDate ? Number(dueDate.slice(8)) : 1;
  const options = [
    { value: "daily", label: "Every day" },
    { value: `weekly:${wd}`, label: `Every ${WEEKDAYS[wd - 1]}` },
    { value: `monthly:${dom}`, label: `Monthly on day ${dom}` },
  ];
  if (value && !options.some((o) => o.value === value)) options.push({ value, label: describeRecurrence(value) ?? value });
  return (
    <Combo value={value} onChange={onChange} emptyLabel="Does not repeat" options={options} width={220}>
      <FieldButton icon={<Repeat />} placeholder="Does not repeat">
        {describeRecurrence(value) ?? undefined}
      </FieldButton>
    </Combo>
  );
}

export function OptionField<T extends string>({ value, options, onChange, icon, render }: { value: T; options: readonly T[]; onChange: (v: T) => void; icon?: ReactNode; render?: (v: T) => ReactNode }) {
  return (
    <Combo value={value} onChange={(v) => v && onChange(v as T)} options={options.map((o) => ({ value: o, label: o.charAt(0).toUpperCase() + o.slice(1) }))} width={200}>
      <FieldButton icon={icon}>{render ? render(value) : value.charAt(0).toUpperCase() + value.slice(1)}</FieldButton>
    </Combo>
  );
}
