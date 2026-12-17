import { useMemo, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { ArrowRight, Eye, Sparkles, Undo2, User, Wrench, X } from "lucide-react";
import { appPath, type AuditEntry, type Member } from "@shared/types";
import { describeRecurrence } from "@shared/dates";
import { formatEur } from "@shared/overview";
import { addDays, cn, firstName, longDate, shortDate, timeOf, today } from "@/lib/utils";
import { useActiveMembers, useAudit, useAuditStats, useCompanies, useDeals, useMe, useMembers, useProjects, useUndo, type AuditItem, type AuditStats } from "@/lib/queries";
import { PageHeader } from "@/components/AppShell";
import { changedKeys, FIELD_LABEL } from "@/components/Timeline";
import { Combo } from "@/components/ui/combo";
import { Chip } from "@/components/ui/chip";
import { Avatar, Card, ClaudeMark, EmptyState, Skeleton } from "@/components/ui/misc";
import { Tip } from "@/components/ui/overlay";
import { Button } from "@/components/ui/button";

const PAGE = 60;

export default function AiActivityPage() {
  const [params, setParams] = useSearchParams();
  const member = params.get("member");
  const tool = params.get("tool");
  const writes = params.get("all") !== "1"; // writes only by default; reads are logged but noisy
  const [limit, setLimit] = useState(PAGE);
  const set = (k: string, v: string | null) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
    setLimit(PAGE);
  };
  const feed = useAudit({ member: member ?? undefined, tool: tool ?? undefined, writes, limit });
  const stats = useAuditStats().data;
  const members = useActiveMembers();
  const toolOptions = useMemo(() => {
    const names = new Set<string>([...(stats?.perTool.map((t) => t.tool) ?? []), ...(feed.data?.map((e) => e.toolName).filter(Boolean) as string[]) ?? []]);
    if (tool) names.add(tool);
    return [...names].sort().map((n) => ({ value: n, label: n, icon: <Wrench className="size-3.5 text-muted" /> }));
  }, [stats, feed.data, tool]);
  const memberSel = members.find((m) => m.id === member);
  const filtered = !!(member || tool || !writes);

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title="AI activity" subtitle="Everything Claude did in HQ. Every change can be undone.">
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto px-4 pb-2.5 md:px-6">
          <Combo
            value={member}
            onChange={(v) => set("member", v)}
            placeholder="Member"
            options={members.map((m) => ({ value: m.id, label: m.name, icon: <Avatar member={m} size={16} /> }))}
          >
            <Chip active={!!memberSel} icon={memberSel ? <Avatar member={memberSel} size={14} /> : <User />} caret>
              {memberSel ? `Via ${firstName(memberSel.name)}` : "Member"}
            </Chip>
          </Combo>
          <Combo value={tool} onChange={(v) => set("tool", v)} placeholder="Tool" options={toolOptions} width={260}>
            <Chip active={!!tool} icon={<Wrench />} caret>
              {tool ?? "Tool"}
            </Chip>
          </Combo>
          <Chip active={!writes} icon={<Eye />} onClick={() => set("all", writes ? "1" : null)}>
            Include reads
          </Chip>
          {filtered ? (
            <button
              onClick={() => setParams(new URLSearchParams(), { replace: true })}
              className="ml-1 inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-[12.5px] text-muted transition-colors hover:bg-hover hover:text-fg"
            >
              <X className="size-3.5" />
              Clear
            </button>
          ) : null}
        </div>
      </PageHeader>

      <div className="mx-auto w-full max-w-[1100px] px-4 pb-24 pt-5 md:px-6">
        <StatsStrip stats={stats} />
        <div className="mt-6">
          {feed.isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-14" />
              ))}
            </div>
          ) : !feed.data?.length ? (
            <EmptyState
              icon={<Sparkles />}
              title={filtered ? "No Claude actions match these filters." : "Nothing yet. Once Claude is connected, every action it takes shows up here."}
              action={
                filtered ? (
                  <Button size="sm" onClick={() => setParams(new URLSearchParams(), { replace: true })}>
                    Clear filters
                  </Button>
                ) : (
                  <Link to="/settings/claude">
                    <Button size="sm" variant="accent">
                      Connect Claude
                    </Button>
                  </Link>
                )
              }
            />
          ) : (
            <Feed items={feed.data} />
          )}
          {feed.data && feed.data.length >= limit && limit < 200 ? (
            <div className="mt-4 flex justify-center">
              <Button size="sm" variant="ghost" onClick={() => setLimit((l) => Math.min(200, l + PAGE))}>
                Show more
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/* ---------- Stats ---------- */

function StatsStrip({ stats }: { stats: AuditStats | undefined }) {
  const members = useMembers();
  if (!stats) return <Skeleton className="h-[148px] rounded-2xl" />;
  const t = today();
  const counts = new Map(stats.perDay.map((d) => [d.day, d.count]));
  const days = Array.from({ length: stats.days }, (_, i) => addDays(t, i - stats.days + 1)).map((d) => ({ day: d, count: counts.get(d) ?? 0 }));
  const max = Math.max(1, ...days.map((d) => d.count));
  const perMember = [...stats.perMember].sort((a, b) => b.count - a.count);
  const memberMax = Math.max(1, ...perMember.map((m) => m.count));
  const toolMax = Math.max(1, ...stats.perTool.map((x) => x.count));

  return (
    <Card className="grid grid-cols-1 divide-y divide-line md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)] md:divide-x md:divide-y-0">
      <div className="p-4">
        <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">Last {stats.days} days</p>
        <p className="mt-1 text-[13px] text-muted">
          <span className="tnum text-[22px] font-semibold text-fg">{stats.total}</span> actions <span className="text-faint">|</span>{" "}
          <span className="tnum font-medium text-fg">{stats.writes}</span> changes
        </p>
        <div className="mt-3 flex h-[64px] items-end gap-[2px]" role="img" aria-label={`Claude actions per day, last ${stats.days} days`}>
          {days.map((d) => (
            <Tip key={d.day} content={`${shortDate(d.day)} | ${d.count} ${d.count === 1 ? "action" : "actions"}`}>
              <div className="group flex h-full flex-1 items-end">
                <div
                  className={cn(
                    "w-full rounded-t-[4px] transition-opacity duration-150",
                    d.count ? "bg-accent-ink group-hover:opacity-80 dark:bg-accent" : "h-px bg-line-strong",
                  )}
                  style={d.count ? { height: `${Math.max(6, (d.count / max) * 100)}%` } : undefined}
                />
              </div>
            </Tip>
          ))}
        </div>
        <div className="mt-1.5 flex justify-between text-[11px] text-faint">
          <span>{shortDate(days[0].day)}</span>
          <span>Today</span>
        </div>
        <table className="sr-only">
          <tbody>
            {days.map((d) => (
              <tr key={d.day}>
                <td>{d.day}</td>
                <td>{d.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="p-4">
        <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">By member</p>
        <ul className="mt-2.5 space-y-2">
          {perMember.length ? (
            perMember.map((m) => {
              const mem = members.find((x) => x.id === m.memberId);
              return (
                <Bar key={m.memberId ?? "-"} label={<span className="flex min-w-0 items-center gap-1.5"><Avatar member={mem} size={16} /><span className="truncate">{mem?.name ?? "Unknown"}</span></span>} value={m.count} max={memberMax} />
              );
            })
          ) : (
            <li className="text-[12.5px] text-faint">No actions yet.</li>
          )}
        </ul>
      </div>
      <div className="p-4">
        <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">Top tools</p>
        <ul className="mt-2.5 space-y-2">
          {stats.perTool.length ? (
            stats.perTool.slice(0, 5).map((x) => <Bar key={x.tool} label={<span className="truncate font-mono text-[11.5px]">{x.tool}</span>} value={x.count} max={toolMax} />)
          ) : (
            <li className="text-[12.5px] text-faint">No tools used yet.</li>
          )}
        </ul>
      </div>
    </Card>
  );
}

function Bar({ label, value, max }: { label: ReactNode; value: number; max: number }) {
  return (
    <li>
      <div className="flex items-center gap-2 text-[12.5px]">
        <span className="min-w-0 flex-1 truncate text-fg-2">{label}</span>
        <span className="tnum shrink-0 text-muted">{value}</span>
      </div>
      <div className="mt-1 h-1 rounded-full bg-subtle">
        <div className="h-1 rounded-full bg-accent-ink dark:bg-accent" style={{ width: `${(value / max) * 100}%` }} />
      </div>
    </li>
  );
}

/* ---------- Feed ---------- */

function dayLabel(day: string) {
  const t = today();
  if (day === t) return "Today";
  if (day === addDays(t, -1)) return "Yesterday";
  return longDate(day);
}

function localDay(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function Feed({ items }: { items: AuditItem[] }) {
  const groups = useMemo(() => {
    const out: { day: string; items: AuditItem[] }[] = [];
    for (const e of items) {
      const day = localDay(e.createdAt);
      const last = out[out.length - 1];
      if (last?.day === day) last.items.push(e);
      else out.push({ day, items: [e] });
    }
    return out;
  }, [items]);
  return (
    <div className="space-y-6">
      {groups.map((g) => (
        <section key={g.day}>
          <h2 className="px-1 pb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">{dayLabel(g.day)}</h2>
          <ol className="relative">
            {g.items.map((e) => (
              <FeedItem key={e.id} e={e} />
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

function FeedItem({ e }: { e: AuditItem }) {
  const members = useMembers();
  const me = useMe().data?.member;
  const undo = useUndo();
  const via = members.find((m) => m.id === e.actorMemberId);
  const undoneBy = members.find((m) => m.id === e.undoneBy);
  const isRead = e.action === "read";
  const canUndo = !isRead && !e.undoneAt && e.action !== "undo" && e.action !== "delete";
  const href = !isRead && e.entityId !== "-" && e.action !== "archive" ? appPath(e.entityType, e.entityId, { companyId: (e.after?.companyId as string | null) ?? null }) : null;

  return (
    <li className="group relative flex gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-hover/60">
      <span className="mt-0.5 shrink-0">{isRead ? <span className="inline-flex size-5 items-center justify-center rounded-full bg-subtle text-muted"><Eye className="size-3" /></span> : <ClaudeMark size={20} />}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className={cn("text-[13.5px] leading-snug", isRead && "text-fg-2", e.undoneAt && "text-muted line-through decoration-faint")}>
              {href ? (
                <Link to={href} className="hover:underline hover:underline-offset-4">
                  {e.summary}
                </Link>
              ) : (
                e.summary
              )}
            </p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12px] text-faint">
              <span className="inline-flex items-center gap-1">
                <Avatar member={via} size={13} />
                via {via ? (via.id === me?.id ? "you" : firstName(via.name)) : "unknown"}
              </span>
              <span>|</span>
              <span className="font-mono text-[11.5px]">{e.toolName ?? e.source}</span>
              <span>|</span>
              <span className="tnum">{timeOf(e.createdAt)}</span>
              {e.undoneAt ? (
                <>
                  <span>|</span>
                  <span className="inline-flex items-center gap-1 font-medium text-warn-ink">
                    <Undo2 className="size-3" />
                    Undone by {undoneBy ? (undoneBy.id === me?.id ? "you" : firstName(undoneBy.name)) : "someone"}
                  </span>
                </>
              ) : null}
            </p>
          </div>
          {canUndo ? (
            <Button
              size="xs"
              variant="ghost"
              disabled={undo.isPending}
              onClick={() => undo.mutate(e.id)}
              className="shrink-0 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
            >
              <Undo2 />
              Undo
            </Button>
          ) : null}
        </div>
        {!isRead ? <div className={cn(e.undoneAt && "opacity-50")}><Diff e={e} /></div> : null}
        {e.children.length ? (
          <ul className="mt-1.5 space-y-0.5">
            {e.children.map((c) => (
              <li key={c.id} className="flex items-center gap-1.5 text-[12px] text-muted">
                <ArrowRight className="size-3 shrink-0 text-faint" />
                <span className="truncate">{c.summary ?? `${c.action} ${c.entityType}`}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </li>
  );
}

/* ---------- Readable diff ---------- */

const CREATE_FIELDS = ["ownerId", "dueDate", "stage", "valueEur", "companyId", "projectId", "platform", "publishAt", "priority", "recurrence", "type"];

function useValueFormatter() {
  const members = useMembers();
  const companies = useCompanies().data ?? [];
  const deals = useDeals().data ?? [];
  const projects = useProjects().data ?? [];
  return (key: string, v: unknown): string => {
    if (v === null || v === undefined || v === "") return "none";
    switch (key) {
      case "ownerId":
        return memberName(members, v as string);
      case "companyId":
        return companies.find((c) => c.id === v)?.name ?? "a company";
      case "dealId":
        return deals.find((d) => d.id === v)?.title ?? "a deal";
      case "projectId":
        return projects.find((p) => p.id === v)?.name ?? "a project";
      case "dueDate":
      case "nextStepDue":
      case "expectedClose":
        return shortDate(v as string);
      case "publishAt": {
        const s = String(v);
        return s.length > 10 ? `${shortDate(s.slice(0, 10))} ${s.slice(11, 16)}` : shortDate(s);
      }
      case "valueEur":
        return formatEur(Number(v));
      case "recurrence":
        return describeRecurrence(v as string) ?? "none";
      case "archivedAt":
      case "completedAt":
        return "yes";
      default: {
        const s = typeof v === "string" ? v : JSON.stringify(v);
        return s.length > 80 ? `${s.slice(0, 80)}...` : s;
      }
    }
  };
}

function memberName(members: Member[], id: string) {
  return members.find((m) => m.id === id)?.name ?? "someone";
}

function Diff({ e }: { e: Pick<AuditEntry, "action" | "before" | "after"> }) {
  const fmt = useValueFormatter();
  if (e.action === "create" && e.after) {
    const fields = CREATE_FIELDS.filter((k) => e.after![k] !== null && e.after![k] !== undefined && !(k === "priority" && e.after![k] === "normal"));
    if (!fields.length) return null;
    return (
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {fields.map((k) => (
          <span key={k} className="inline-flex h-[22px] items-center gap-1 rounded-md bg-subtle px-1.5 text-[12px]">
            <span className="text-faint">{FIELD_LABEL[k] ?? k}</span>
            <span className="text-fg-2">{fmt(k, e.after![k])}</span>
          </span>
        ))}
      </div>
    );
  }
  const keys = changedKeys(e).filter((k) => k !== "archivedAt" && k !== "completedAt");
  if (!keys.length) return null;
  return (
    <div className="mt-1.5 inline-flex max-w-full flex-col gap-0.5 rounded-lg border border-line bg-panel px-2.5 py-1.5">
      {keys.slice(0, 6).map((k) => (
        <div key={k} className="flex min-w-0 items-baseline gap-2 text-[12.5px]">
          <span className="w-[92px] shrink-0 text-faint">{FIELD_LABEL[k] ?? k}</span>
          <span className="min-w-0 truncate text-muted line-through decoration-faint">{fmt(k, e.before?.[k])}</span>
          <ArrowRight className="size-3 shrink-0 self-center text-faint" />
          <span className="min-w-0 truncate font-medium text-fg">{fmt(k, e.after?.[k])}</span>
        </div>
      ))}
    </div>
  );
}
