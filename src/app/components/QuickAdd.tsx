import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { Building2, Calendar, CornerDownLeft, Flag } from "lucide-react";
import { dueLabel, cn } from "@/lib/utils";
import { ui, useUi } from "@/lib/store";
import { parseQuickAdd } from "@/lib/quickadd";
import { useCompanies, useMe, useTaskActions } from "@/lib/queries";
import { Dialog, DialogContent } from "./ui/overlay";
import { Avatar, Kbd } from "./ui/misc";
import { CompanyField, DateField, MemberField } from "./fields";

/** Press C anywhere. Natural language: "Send Storck deck friday @Zaid #Storck !high". */
export function QuickAdd() {
  const { open, defaults } = useUi((s) => s.quickAdd);
  const me = useMe().data;
  const companies = useCompanies().data ?? [];
  const { create } = useTaskActions();
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [override, setOverride] = useState<{ ownerId?: string | null; dueDate?: string | null; companyId?: string | null }>({});
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setText("");
      setOverride({});
    }
  }, [open]);

  const parsed = useMemo(() => parseQuickAdd(text, { members: me?.members ?? [], companies }), [text, me?.members, companies]);
  const ownerId = override.ownerId !== undefined ? override.ownerId : (parsed.ownerId ?? (defaults?.ownerId as string | undefined) ?? me?.member.id ?? null);
  const dueDate = override.dueDate !== undefined ? override.dueDate : (parsed.dueDate ?? defaults?.dueDate ?? null);
  const companyId = override.companyId !== undefined ? override.companyId : (parsed.companyId ?? defaults?.companyId ?? null);
  const owner = me?.members.find((m) => m.id === ownerId);

  const submit = (keepOpen: boolean) => {
    if (!parsed.title) return;
    create.mutate(
      {
        title: parsed.title,
        ownerId,
        dueDate,
        companyId,
        priority: parsed.priority ?? defaults?.priority ?? "normal",
        dealId: defaults?.dealId ?? null,
        projectId: defaults?.projectId ?? null,
      },
      {
        onSuccess: (t) =>
          toast.success("Task created", {
            description: t.title,
            action: { label: "Open", onClick: () => navigate(`?task=${t.id}`) },
          }),
      },
    );
    if (keepOpen) {
      setText("");
      setOverride({});
      inputRef.current?.focus();
    } else ui.set({ quickAdd: { open: false } });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => ui.set({ quickAdd: { open: o, defaults: o ? defaults : undefined } })}>
      <DialogContent title="New task" hideTitle position="top" className="max-w-xl overflow-hidden">
        <div className="px-4 pt-4">
          <input
            ref={inputRef}
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submit(e.shiftKey || e.metaKey || e.ctrlKey);
              }
            }}
            placeholder="What needs doing?"
            className="w-full bg-transparent text-[17px] font-medium outline-none placeholder:text-faint"
          />
          <p className="mt-1.5 text-[12px] text-faint">
            Try <span className="text-muted">Send Storck deck friday @Zaid #Storck !high</span>
          </p>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1 px-3 pb-3">
          <MemberField value={ownerId} onChange={(v) => setOverride((o) => ({ ...o, ownerId: v }))} compact />
          <DateField value={dueDate} onChange={(v) => setOverride((o) => ({ ...o, dueDate: v }))} placeholder="Due date" />
          <CompanyField value={companyId} onChange={(v) => setOverride((o) => ({ ...o, companyId: v }))} placeholder="Company" />
          {parsed.priority ? (
            <span className="inline-flex h-7 items-center gap-1.5 rounded-lg px-2 text-[13px] text-danger-ink">
              <Flag className="size-3.5" />
              High
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-3 border-t border-line bg-subtle/60 px-4 py-2.5">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-[12px] text-muted">
            {parsed.chips.length ? (
              parsed.chips.map((c, i) => (
                <span key={i} className={cn("inline-flex items-center gap-1 rounded-md bg-panel px-1.5 py-0.5 shadow-sm", c.kind === "priority" && "text-danger-ink")}>
                  {c.kind === "date" ? <Calendar className="size-3" /> : c.kind === "company" ? <Building2 className="size-3" /> : c.kind === "owner" ? <Avatar member={owner} size={12} /> : <Flag className="size-3" />}
                  {c.kind === "date" && dueDate ? dueLabel(dueDate) : c.label}
                </span>
              ))
            ) : (
              <span>
                <Kbd>@</Kbd> owner <Kbd>#</Kbd> company <Kbd>!</Kbd> high, dates in plain words
              </span>
            )}
          </div>
          <span className="hidden items-center gap-1 text-[11.5px] text-faint sm:flex">
            <Kbd>⇧</Kbd>
            <Kbd>↵</Kbd> add another
          </span>
          <button
            disabled={!parsed.title}
            onClick={() => submit(false)}
            className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-fg px-2.5 text-[12.5px] font-medium text-bg disabled:opacity-40"
          >
            Create
            <CornerDownLeft className="size-3" />
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
