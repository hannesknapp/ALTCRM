import { useState } from "react";
import { ArrowRightLeft, CheckCircle2, Mail, MessageSquare, Phone, Users, type LucideIcon } from "lucide-react";
import type { Activity, ActivityType, AuditEntry } from "@shared/types";
import { LOGGABLE_ACTIVITY_TYPES } from "@shared/types";
import { ago, cn, shortDate } from "@/lib/utils";
import { useActivityActions, useEntityAudit, useMembers } from "@/lib/queries";
import { Avatar, ClaudeMark, Segmented } from "./ui/misc";
import { Textarea } from "./ui/input";
import { Button } from "./ui/button";

export const ACTIVITY_ICON: Record<ActivityType, LucideIcon> = {
  note: MessageSquare,
  call: Phone,
  email: Mail,
  meeting: Users,
  "stage change": ArrowRightLeft,
  "task done": CheckCircle2,
};

const VERB: Record<ActivityType, string> = {
  note: "added a note",
  call: "logged a call",
  email: "logged an email",
  meeting: "logged a meeting",
  "stage change": "moved the deal",
  "task done": "finished a task",
};

/** Inline composer: log a note, call, email or meeting on a company, deal or project. */
export function ActivityComposer({ links }: { links: { companyId?: string | null; dealId?: string | null; projectId?: string | null } }) {
  const [type, setType] = useState<(typeof LOGGABLE_ACTIVITY_TYPES)[number]>("note");
  const [body, setBody] = useState("");
  const { log } = useActivityActions();
  const submit = () => {
    if (!body.trim()) return;
    log.mutate({ type, body: body.trim(), ...links }, { onSuccess: () => setBody("") });
  };
  return (
    <div className="rounded-xl border border-line bg-panel shadow-sm transition-colors focus-within:border-line-strong">
      <div className="flex items-center justify-between gap-2 px-2 pt-2">
        <Segmented
          size="xs"
          value={type}
          onChange={setType}
          options={LOGGABLE_ACTIVITY_TYPES.map((t) => {
            const I = ACTIVITY_ICON[t];
            return { value: t, label: <><I />{t.charAt(0).toUpperCase() + t.slice(1)}</> };
          })}
        />
      </div>
      <Textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
        }}
        minRows={2}
        placeholder={type === "note" ? "Write a note..." : `What happened in the ${type}?`}
        className="border-0 bg-transparent shadow-none hover:border-0 focus:ring-0"
      />
      <div className="flex items-center justify-end gap-2 px-2 pb-2">
        <span className="text-[11.5px] text-faint">⌘↵</span>
        <Button size="sm" variant="primary" disabled={!body.trim() || log.isPending} onClick={submit}>
          Log {type}
        </Button>
      </div>
    </div>
  );
}

export function Timeline({ items, empty = "Nothing logged yet. Notes, calls and stage changes appear here." }: { items: Activity[]; empty?: string }) {
  const members = useMembers();
  if (!items.length) return <p className="px-1 py-4 text-[13px] text-muted">{empty}</p>;
  return (
    <ol className="relative flex flex-col">
      {items.map((a, i) => {
        const Icon = ACTIVITY_ICON[a.type];
        const by = members.find((m) => m.id === a.createdBy);
        const quiet = a.type === "stage change" || a.type === "task done";
        return (
          <li key={a.id} className="relative flex gap-3 pb-4">
            {i < items.length - 1 ? <span className="absolute bottom-0 left-[13px] top-7 w-px bg-line" /> : null}
            <span className={cn("relative z-10 mt-0.5 flex size-[27px] shrink-0 items-center justify-center rounded-full border border-line bg-panel text-muted", a.type === "call" && "text-ok", a.type === "meeting" && "text-[#7c8cff]")}>
              <Icon className="size-3.5" />
            </span>
            <div className="min-w-0 flex-1 pt-1">
              <div className="flex flex-wrap items-center gap-x-1.5 text-[12.5px] text-muted">
                <Avatar member={by} size={14} />
                <span className="font-medium text-fg-2">{by?.name.split(" ")[0] ?? "Someone"}</span>
                <span>{VERB[a.type]}</span>
                <span className="text-faint">| {ago(a.occurredAt) || shortDate(a.occurredAt)}</span>
              </div>
              <p className={cn("mt-1 whitespace-pre-wrap text-[13.5px] leading-relaxed", quiet ? "text-muted" : "text-fg")}>{a.body}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export const FIELD_LABEL: Record<string, string> = {
  title: "title",
  name: "name",
  status: "status",
  ownerId: "owner",
  dueDate: "due date",
  priority: "priority",
  notes: "notes",
  companyId: "company",
  dealId: "deal",
  projectId: "project",
  recurrence: "repeat",
  stage: "stage",
  valueEur: "value",
  nextStep: "next step",
  nextStepDue: "next step due",
  publishAt: "publish date",
  archivedAt: "archived",
  completedAt: "completed",
  copy: "copy",
};

export function changedKeys(e: Pick<AuditEntry, "before" | "after">) {
  if (!e.before || !e.after) return [];
  const skip = new Set(["updatedAt", "createdAt", "completedBy", "stageChangedAt", "lastActivityAt", "id"]);
  return Object.keys(e.after).filter((k) => !skip.has(k) && JSON.stringify(e.before![k] ?? null) !== JSON.stringify(e.after![k] ?? null));
}

/** Compact change history of one item, including Claude's edits. */
export function History({ entityType, id }: { entityType: string; id: string }) {
  const { data } = useEntityAudit(entityType, id);
  const members = useMembers();
  if (!data?.length) return null;
  return (
    <div className="flex flex-col gap-1.5">
      {data.slice(0, 12).map((e) => {
        const m = members.find((x) => x.id === e.actorMemberId);
        const keys = changedKeys(e).map((k) => FIELD_LABEL[k] ?? k);
        const what =
          e.action === "create"
            ? "created this"
            : e.action === "complete"
              ? "completed this"
              : e.action === "reopen"
                ? "reopened this"
                : e.action === "archive"
                  ? "archived this"
                  : e.action === "undo"
                    ? "undid a change"
                    : keys.length
                      ? `changed ${keys.slice(0, 3).join(", ")}`
                      : e.action;
        return (
          <div key={e.id} className={cn("flex items-center gap-2 text-[12px] text-muted", e.undoneAt && "line-through opacity-60")}>
            {e.actorType === "claude" ? <ClaudeMark size={14} /> : <Avatar member={m} size={14} />}
            <span className="min-w-0 flex-1 truncate">
              <span className="font-medium text-fg-2">{e.actorType === "claude" ? `Claude (via ${m?.name.split(" ")[0] ?? "?"})` : (m?.name.split(" ")[0] ?? "System")}</span> {what}
            </span>
            <span className="shrink-0 text-faint">{ago(e.createdAt)}</span>
          </div>
        );
      })}
    </div>
  );
}
