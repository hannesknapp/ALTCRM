import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { AlertCircle, ArrowUpRight, CalendarDays, Check, Clock, Plus, Sparkles } from "lucide-react";
import type { ContentPost, Deal, Member, Task } from "@shared/types";
import {
  formatEur,
  groupOpenTasks,
  isNextStepOverdue,
  isStale,
  pipelineSummary,
  recentlyDone,
  staleDays,
  summarize,
  teamLoad,
  upcomingContent,
} from "@shared/overview";
import { cn, ago, dueLabel, firstName, greeting, longDate, today } from "@/lib/utils";
import { ui } from "@/lib/store";
import { useAudit, useCompanies, useContent, useDeals, useMe, useTasks } from "@/lib/queries";
import { TaskList } from "@/components/TaskRow";
import { Avatar, Card, ClaudeMark, EmptyState, Kbd, Segmented, SectionTitle, Skeleton } from "@/components/ui/misc";
import { Tip } from "@/components/ui/overlay";
import { Button } from "@/components/ui/button";
import { PLATFORM_COLOR } from "@/components/platform";

type Scope = "mine" | "team";

export default function HomePage() {
  const me = useMe().data;
  const tasksQ = useTasks();
  const deals = useDeals().data ?? [];
  const posts = useContent().data ?? [];
  const [scope, setScopeState] = useState<Scope>(() => (localStorage.getItem("hq-home-scope") as Scope) || "mine");
  const setScope = (s: Scope) => {
    setScopeState(s);
    localStorage.setItem("hq-home-scope", s);
  };
  const tasks = tasksQ.data ?? [];
  const t = today();
  const summary = useMemo(() => summarize(tasks, t, scope === "mine" ? me?.member.id : null), [tasks, t, scope, me?.member.id]);
  if (!me) return null;

  return (
    <div className="mx-auto w-full max-w-[1480px] px-4 pb-10 md:px-8">
      <header className="flex flex-wrap items-end gap-x-6 gap-y-4 pb-6 pt-7 md:pt-9">
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] font-medium text-muted">{longDate(t)}</p>
          <h1 className="font-display mt-1 text-[28px] font-semibold leading-tight md:text-[32px]">
            {greeting()}, {firstName(me.member.name)}
            <span className="text-accent-ink dark:text-accent">.</span>
          </h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[14px] text-muted">
            <Stat n={summary.openToday} label={scope === "mine" ? "open for you today" : "open today"} />
            <Sep />
            <Stat n={summary.overdue} label="overdue" danger={summary.overdue > 0} />
            <Sep />
            <Stat n={summary.doneThisWeek} label="done this week" />
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Segmented<Scope>
            value={scope}
            onChange={setScope}
            options={[
              { value: "mine", label: "Mine" },
              { value: "team", label: "Team" },
            ]}
          />
          <Button variant="accent" onClick={() => ui.openQuickAdd()}>
            <Plus strokeWidth={2.5} />
            New task
            <Kbd className="ml-0.5 border-accent-fg/15 bg-accent-fg/10 text-accent-fg/70">C</Kbd>
          </Button>
        </div>
      </header>

      <PipelineStrip deals={deals} />

      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="min-w-0 lg:row-span-2 xl:row-span-1">
          {tasksQ.isLoading ? (
            <div className="flex flex-col gap-2 p-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-7" />
              ))}
            </div>
          ) : scope === "mine" ? (
            <MyTasks tasks={tasks.filter((x) => x.ownerId === me.member.id)} />
          ) : (
            <TeamTasks tasks={tasks} members={me.members.filter((m) => !m.archivedAt)} />
          )}
        </Card>
        <RecentlyDone tasks={tasks} members={me.members} />
        <div className="flex min-w-0 flex-col gap-5">
          <UpcomingContent posts={posts} members={me.members} />
          <AiFeed members={me.members} />
        </div>
      </div>
    </div>
  );
}

const Sep = () => <span className="text-faint">|</span>;

function Stat({ n, label, danger }: { n: number; label: string; danger?: boolean }) {
  return (
    <span className={cn(danger && "text-danger-ink")}>
      <span className={cn("tnum font-semibold", danger ? "text-danger-ink" : "text-fg")}>{n}</span> {label}
    </span>
  );
}

function MyTasks({ tasks }: { tasks: Task[] }) {
  const g = groupOpenTasks(tasks, today());
  const empty = !g.overdue.length && !g.today.length && !g.week.length;
  return (
    <div className="flex flex-col p-2 xl:max-h-[calc(100vh-330px)] xl:min-h-[420px] xl:overflow-y-auto">
      {empty ? (
        <EmptyState
          icon={<Check />}
          title="Nothing due in the next 7 days. Plan something, or enjoy the calm."
          action={
            <Button size="sm" onClick={() => ui.openQuickAdd({ dueDate: today() })}>
              <Plus />
              Add a task for today
            </Button>
          }
        />
      ) : null}
      {g.overdue.length ? (
        <Group title="Overdue" count={g.overdue.length} tone="danger">
          <TaskList tasks={g.overdue} showOwner={false} />
        </Group>
      ) : null}
      {g.today.length || !empty ? (
        <Group
          title="Today"
          count={g.today.length}
          right={
            <button onClick={() => ui.openQuickAdd({ dueDate: today() })} className="flex size-6 items-center justify-center rounded-md text-faint hover:bg-hover hover:text-fg" aria-label="Add task for today">
              <Plus className="size-3.5" />
            </button>
          }
        >
          {g.today.length ? <TaskList tasks={g.today} showOwner={false} /> : <p className="px-2 pb-2 text-[13px] text-faint">Nothing due today.</p>}
        </Group>
      ) : null}
      {g.week.length ? (
        <Group title="Next 7 days" count={g.week.length}>
          <TaskList tasks={g.week} showOwner={false} />
        </Group>
      ) : null}
      {g.noDate.length || g.later.length ? (
        <Link to="/tasks" className="mx-2 mb-1 mt-2 flex items-center gap-1 text-[12.5px] text-muted hover:text-fg">
          {g.later.length + g.noDate.length} more later or without a date
          <ArrowUpRight className="size-3" />
        </Link>
      ) : null}
    </div>
  );
}

function Group({ title, count, tone, right, children }: { title: string; count: number; tone?: "danger"; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mb-1">
      <SectionTitle count={count} tone={tone} right={right} className="px-2">
        {title}
      </SectionTitle>
      {children}
    </section>
  );
}

function TeamTasks({ tasks, members }: { tasks: Task[]; members: Member[] }) {
  const loads = teamLoad(members, tasks, today());
  return (
    <div className="grid grid-cols-1 divide-y divide-line md:grid-cols-3 md:divide-x md:divide-y-0 xl:max-h-[calc(100vh-330px)] xl:min-h-[420px]">
      {loads.map((l) => {
        const items = [...l.overdue, ...l.today, ...l.week];
        return (
          <div key={l.member.id} className="flex min-w-0 flex-col xl:overflow-y-auto">
            <div className="sticky top-0 z-10 flex items-center gap-2.5 bg-panel px-3 pb-2 pt-3">
              <Avatar member={l.member} size={26} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-semibold">{firstName(l.member.name)}</p>
                <p className="text-[12px] text-muted">
                  <span className="tnum">{l.open}</span> open
                  {l.overdue.length ? (
                    <>
                      {" "}
                      | <span className="tnum font-medium text-danger-ink">{l.overdue.length} overdue</span>
                    </>
                  ) : null}
                </p>
              </div>
              <Tip content={`New task for ${firstName(l.member.name)}`}>
                <button onClick={() => ui.openQuickAdd({ ownerId: l.member.id })} className="flex size-6 items-center justify-center rounded-md text-faint hover:bg-hover hover:text-fg" aria-label="Add task">
                  <Plus className="size-3.5" />
                </button>
              </Tip>
            </div>
            <div className="px-1.5 pb-2">
              {items.length ? <TaskList tasks={items.slice(0, 12)} showOwner={false} showCompany={false} dense /> : <p className="px-2 py-2 text-[13px] text-faint">Nothing due this week.</p>}
              {items.length > 12 ? <p className="px-2 pt-1 text-[12px] text-muted">{items.length - 12} more</p> : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function PipelineStrip({ deals }: { deals: Deal[] }) {
  const navigate = useNavigate();
  const companies = useCompanies().data ?? [];
  const t = today();
  const stages = pipelineSummary(deals, t).filter((s) => s.stage !== "Lost");
  const attention = deals
    .filter((d) => isNextStepOverdue(d, t) || isStale(d, t))
    .sort((a, b) => (a.nextStepDue ?? "9").localeCompare(b.nextStepDue ?? "9"))
    .slice(0, 4);
  const openValue = stages.filter((s) => s.stage !== "Won").reduce((s, x) => s + x.valueEur, 0);
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-2 px-4 pb-1 pt-3">
        <h2 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">Pipeline</h2>
        <span className="tnum text-[12px] text-faint">{formatEur(openValue)} open</span>
        <Link to="/pipeline" className="ml-auto flex items-center gap-1 text-[12px] text-muted hover:text-fg">
          Open board <ArrowUpRight className="size-3" />
        </Link>
      </div>
      <div className="no-scrollbar flex overflow-x-auto px-2 pb-2">
        {stages.map((s, i) => (
          <button
            key={s.stage}
            onClick={() => navigate("/pipeline")}
            className={cn("group relative min-w-[120px] flex-1 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-hover", s.stage === "Won" && "md:ml-2")}
          >
            {i > 0 && s.stage !== "Won" ? <span className="absolute left-0 top-3 bottom-3 w-px bg-line" /> : null}
            <span className={cn("flex items-center gap-1.5 text-[12px] text-muted", s.stage === "Won" && "text-accent-ink dark:text-accent")}>
              {s.stage === "Won" ? <span className="size-1.5 rounded-full bg-accent" /> : null}
              {s.stage}
              {s.overdueNextSteps ? (
                <Tip content={`${s.overdueNextSteps} overdue next step${s.overdueNextSteps > 1 ? "s" : ""}`}>
                  <span className="size-1.5 rounded-full bg-danger" />
                </Tip>
              ) : null}
            </span>
            <span className="mt-0.5 flex items-baseline gap-2">
              <span className="tnum text-[20px] font-semibold leading-none">{s.count}</span>
              <span className="tnum truncate text-[12.5px] text-muted">{s.valueEur ? formatEur(s.valueEur, true) : ""}</span>
            </span>
          </button>
        ))}
      </div>
      {attention.length ? (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-line bg-subtle/50 px-4 py-2">
          <span className="mr-1 flex items-center gap-1 text-[12px] font-medium text-muted">
            <AlertCircle className="size-3.5" />
            Needs attention
          </span>
          {attention.map((d) => {
            const overdue = isNextStepOverdue(d, t);
            const co = companies.find((c) => c.id === d.companyId);
            return (
              <Link
                key={d.id}
                to={`?deal=${d.id}`}
                className={cn(
                  "inline-flex h-6 max-w-[320px] items-center gap-1.5 rounded-md border px-2 text-[12px] transition-colors",
                  overdue ? "border-danger/25 bg-danger-soft text-danger-ink hover:border-danger/50" : "border-warn/25 bg-warn-soft text-warn-ink hover:border-warn/50",
                )}
              >
                <span className="truncate font-medium">{co?.name ?? d.title}</span>
                <span className="truncate opacity-80">{overdue ? `${d.nextStep ?? "Next step"} | ${dueLabel(d.nextStepDue)}` : `No activity ${staleDays(d, t)}d`}</span>
              </Link>
            );
          })}
        </div>
      ) : null}
    </Card>
  );
}

function RecentlyDone({ tasks, members }: { tasks: Task[]; members: Member[] }) {
  const done = recentlyDone(tasks, 10);
  return (
    <Card className="min-w-0 self-start">
      <div className="px-4 pt-3">
        <SectionTitle className="px-0">Recently done</SectionTitle>
      </div>
      {done.length ? (
        <ul className="px-2 pb-2">
          {done.map((t) => {
            const m = members.find((x) => x.id === t.completedBy);
            return (
              <li key={t.id}>
                <Link to={`?task=${t.id}`} className="flex h-8 items-center gap-2.5 rounded-lg px-2 hover:bg-hover">
                  <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-accent text-accent-fg">
                    <Check className="size-2.5" strokeWidth={3.5} />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[13px] text-fg-2">{t.title}</span>
                  <Tip content={m?.name ?? "Someone"}>
                    <span className="inline-flex">
                      <Avatar member={m} size={16} />
                    </span>
                  </Tip>
                  <span className="tnum w-[64px] shrink-0 text-right text-[11.5px] text-faint">{ago(t.completedAt)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState title="Finished tasks show up here, with who did them and when." className="py-6" />
      )}
    </Card>
  );
}

function UpcomingContent({ posts, members }: { posts: ContentPost[]; members: Member[] }) {
  const next = upcomingContent(posts, today(), 5);
  return (
    <Card className="min-w-0">
      <div className="flex items-center px-4 pt-3">
        <SectionTitle className="flex-1 px-0">Coming up in content</SectionTitle>
        <Link to="/content" className="text-[12px] text-muted hover:text-fg">
          Calendar
        </Link>
      </div>
      {next.length ? (
        <ul className="px-2 pb-2">
          {next.map((p) => {
            const m = members.find((x) => x.id === p.ownerId);
            const day = p.publishAt!.slice(0, 10);
            const soon = day <= today() || dueLabel(day) === "Tomorrow";
            return (
              <li key={p.id}>
                <Link to={`?post=${p.id}`} className="flex h-9 items-center gap-2.5 rounded-lg px-2 hover:bg-hover">
                  <span className={cn("tnum w-[58px] shrink-0 text-[12px] font-medium", soon && p.status !== "scheduled" ? "text-warn-ink" : "text-muted")}>{dueLabel(day)}</span>
                  <span className="size-2 shrink-0 rounded-full" style={{ background: PLATFORM_COLOR[p.platform] }} />
                  <span className="min-w-0 flex-1 truncate text-[13px]">{p.title}</span>
                  {soon && p.status !== "scheduled" ? (
                    <Tip content={`Still ${p.status}`}>
                      <Clock className="size-3.5 shrink-0 text-warn-ink" />
                    </Tip>
                  ) : null}
                  <Avatar member={m} size={16} />
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState
          icon={<CalendarDays />}
          title="No posts planned. A steady rhythm beats a perfect post."
          className="py-6"
          action={
            <Link to="/content?new=post" className="text-[12.5px] font-medium underline underline-offset-4">
              Plan a post
            </Link>
          }
        />
      )}
    </Card>
  );
}

function AiFeed({ members }: { members: Member[] }) {
  const { data } = useAudit({ writes: true, limit: 5 });
  return (
    <Card className="min-w-0">
      <div className="flex items-center px-4 pt-3">
        <SectionTitle className="flex-1 px-0">AI activity</SectionTitle>
        <Link to="/ai" className="text-[12px] text-muted hover:text-fg">
          All
        </Link>
      </div>
      {data?.length ? (
        <ul className="px-2 pb-2">
          {data.map((e) => {
            const m = members.find((x) => x.id === e.actorMemberId);
            return (
              <li key={e.id}>
                <Link to="/ai" className="flex items-start gap-2.5 rounded-lg px-2 py-1.5 hover:bg-hover">
                  <span className="mt-0.5">
                    <ClaudeMark size={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn("line-clamp-1 text-[13px]", e.undoneAt && "text-muted line-through")}>{e.summary}</span>
                    <span className="block text-[11.5px] text-faint">
                      via {firstName(m?.name)} | {ago(e.createdAt)}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState
          icon={<Sparkles />}
          title="When Claude changes something, it shows up here and can be undone."
          className="py-6"
          action={
            <Link to="/settings/claude" className="text-[12.5px] font-medium underline underline-offset-4">
              Connect Claude
            </Link>
          }
        />
      )}
    </Card>
  );
}
