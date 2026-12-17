import { addDays, diffDays, startOfWeek } from "./dates";
import type { ContentPost, Deal, DealStage, Member, Task } from "./types";
import { DEAL_STAGES } from "./types";

/** The Home screen logic. The UI and the MCP `get_overview` tool share it, so both always agree. */

export const STALE_DAYS = 7;
export const WEEK_AHEAD_DAYS = 7;

export const isOpenTask = (t: Task) => t.status !== "done" && !t.archivedAt;

const byDueThenPriority = (a: Task, b: Task) =>
  (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") ||
  (a.priority === b.priority ? 0 : a.priority === "high" ? -1 : 1) ||
  a.createdAt.localeCompare(b.createdAt);

export interface TaskGroups {
  overdue: Task[];
  today: Task[];
  week: Task[];
  later: Task[];
  noDate: Task[];
}

export function groupOpenTasks(tasks: Task[], today: string): TaskGroups {
  const groups: TaskGroups = { overdue: [], today: [], week: [], later: [], noDate: [] };
  const weekEnd = addDays(today, WEEK_AHEAD_DAYS);
  for (const t of tasks) {
    if (!isOpenTask(t)) continue;
    if (!t.dueDate) groups.noDate.push(t);
    else if (t.dueDate < today) groups.overdue.push(t);
    else if (t.dueDate === today) groups.today.push(t);
    else if (t.dueDate <= weekEnd) groups.week.push(t);
    else groups.later.push(t);
  }
  for (const k of Object.keys(groups) as (keyof TaskGroups)[]) groups[k].sort(byDueThenPriority);
  return groups;
}

export function recentlyDone(tasks: Task[], limit = 10): Task[] {
  return tasks
    .filter((t) => t.status === "done" && t.completedAt && !t.archivedAt)
    .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""))
    .slice(0, limit);
}

export function doneSince(tasks: Task[], sinceDate: string): number {
  return tasks.filter((t) => t.status === "done" && !t.archivedAt && t.completedAt && t.completedAt.slice(0, 10) >= sinceDate).length;
}

export interface Summary {
  openToday: number;
  overdue: number;
  doneThisWeek: number;
}

export function summarize(tasks: Task[], today: string, memberId?: string | null): Summary {
  const mine = memberId ? tasks.filter((t) => t.ownerId === memberId) : tasks;
  const g = groupOpenTasks(mine, today);
  return {
    openToday: g.today.length,
    overdue: g.overdue.length,
    doneThisWeek: doneSince(mine, startOfWeek(today)),
  };
}

export function summaryLine(s: Summary, scope: "mine" | "team"): string {
  const who = scope === "mine" ? "for you " : "";
  return `${s.openToday} open ${who}today | ${s.overdue} overdue | ${s.doneThisWeek} done this week`;
}

export function lastTouch(d: Deal): string {
  return d.lastActivityAt ?? d.stageChangedAt ?? d.createdAt;
}

export function isOpenDeal(d: Deal) {
  return !d.archivedAt && d.stage !== "Won" && d.stage !== "Lost";
}

export function staleDays(d: Deal, today: string): number {
  return diffDays(lastTouch(d).slice(0, 10), today);
}

export function isStale(d: Deal, today: string): boolean {
  return isOpenDeal(d) && staleDays(d, today) >= STALE_DAYS;
}

export function isNextStepOverdue(d: Deal, today: string): boolean {
  return isOpenDeal(d) && !!d.nextStepDue && d.nextStepDue < today;
}

export interface StageSummary {
  stage: DealStage;
  count: number;
  valueEur: number;
  overdueNextSteps: number;
  stale: number;
}

export function pipelineSummary(deals: Deal[], today: string): StageSummary[] {
  return DEAL_STAGES.map((stage) => {
    const inStage = deals.filter((d) => d.stage === stage && !d.archivedAt);
    return {
      stage,
      count: inStage.length,
      valueEur: inStage.reduce((sum, d) => sum + (d.valueEur ?? 0), 0),
      overdueNextSteps: inStage.filter((d) => isNextStepOverdue(d, today)).length,
      stale: inStage.filter((d) => isStale(d, today)).length,
    };
  });
}

export function upcomingContent(posts: ContentPost[], today: string, limit = 5): ContentPost[] {
  return posts
    .filter((p) => !p.archivedAt && p.status !== "posted" && p.publishAt && p.publishAt.slice(0, 10) >= today)
    .sort((a, b) => (a.publishAt ?? "").localeCompare(b.publishAt ?? ""))
    .slice(0, limit);
}

export interface MemberLoad {
  member: Member;
  open: number;
  overdue: Task[];
  today: Task[];
  week: Task[];
}

export function teamLoad(members: Member[], tasks: Task[], today: string): MemberLoad[] {
  return members
    .filter((m) => !m.archivedAt)
    .map((member) => {
      const g = groupOpenTasks(
        tasks.filter((t) => t.ownerId === member.id),
        today,
      );
      return {
        member,
        open: g.overdue.length + g.today.length + g.week.length + g.later.length + g.noDate.length,
        overdue: g.overdue,
        today: g.today,
        week: g.week,
      };
    });
}

export function formatEur(n: number | null | undefined, compact = false): string {
  if (n == null) return "";
  if (compact && n >= 1000) {
    const k = n / 1000;
    return `€${k >= 100 ? Math.round(k) : Math.round(k * 10) / 10}k`;
  }
  return new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n);
}
