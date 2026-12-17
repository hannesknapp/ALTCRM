import { companies, contentPosts, deals, projects, auditLog } from "../db/schema";
import { and, desc, eq, isNull } from "drizzle-orm";
import { appPath } from "@shared/types";
import type { Activity, AuditEntry, Company, ContentPost, Contact, Deal, Member, Project, Task } from "@shared/types";
import { describeRecurrence } from "@shared/dates";
import {
  groupOpenTasks,
  isNextStepOverdue,
  isStale,
  pipelineSummary,
  recentlyDone,
  staleDays,
  summarize,
  upcomingContent,
} from "@shared/overview";
import { listTasks } from "./tasks";
import type { Ctx } from "./core";
import { changedFields } from "./audit";

/**
 * Compact JSON for Claude: ids, titles, names instead of ids, and app URLs.
 * Null fields are dropped so results stay short.
 */
export class Presenter {
  private constructor(
    private base: string,
    private memberNames: Map<string, string>,
    private companyNames: Map<string, string>,
    private today: string,
  ) {}

  static async create(ctx: Ctx) {
    const [members, cos] = await Promise.all([
      ctx.members(),
      ctx.db.select({ id: companies.id, name: companies.name }).from(companies),
    ]);
    return new Presenter(
      (ctx.env.APP_URL || "").replace(/\/$/, ""),
      new Map(members.map((m) => [m.id, m.name])),
      new Map(cos.map((c) => [c.id, c.name])),
      ctx.today(),
    );
  }

  url(type: string, id: string, extra?: { companyId?: string | null }) {
    return this.base + appPath(type, id, extra);
  }
  member(id: string | null | undefined) {
    return id ? (this.memberNames.get(id) ?? id) : undefined;
  }
  company(id: string | null | undefined) {
    return id ? (this.companyNames.get(id) ?? id) : undefined;
  }

  task(t: Task) {
    return clean({
      id: t.id,
      title: t.title,
      status: t.status,
      owner: this.member(t.ownerId),
      due: t.dueDate,
      overdue: t.status !== "done" && !!t.dueDate && t.dueDate < this.today ? true : undefined,
      priority: t.priority === "high" ? "high" : undefined,
      company: this.company(t.companyId),
      companyId: t.companyId,
      dealId: t.dealId,
      projectId: t.projectId,
      repeats: describeRecurrence(t.recurrence),
      completedAt: t.completedAt,
      completedBy: this.member(t.completedBy),
      notes: t.notes ? truncate(t.notes, 400) : undefined,
      url: this.url("task", t.id),
    });
  }

  deal(d: Deal) {
    return clean({
      id: d.id,
      title: d.title,
      company: this.company(d.companyId),
      companyId: d.companyId,
      stage: d.stage,
      valueEur: d.valueEur,
      offer: d.offer,
      owner: this.member(d.ownerId),
      expectedClose: d.expectedClose,
      nextStep: d.nextStep,
      nextStepDue: d.nextStepDue,
      nextStepOverdue: isNextStepOverdue(d, this.today) || undefined,
      staleDays: isStale(d, this.today) ? staleDays(d, this.today) : undefined,
      lostReason: d.lostReason,
      url: this.url("deal", d.id),
    });
  }

  companyRow(c: Company & { openDeals?: number; openDealValue?: number; openTasks?: number; lastContactAt?: string | null }) {
    return clean({
      id: c.id,
      name: c.name,
      status: c.status,
      website: c.website,
      industry: c.industry,
      size: c.size,
      source: c.source,
      openDeals: c.openDeals || undefined,
      openDealValueEur: c.openDealValue || undefined,
      openTasks: c.openTasks || undefined,
      lastContactAt: c.lastContactAt?.slice(0, 10),
      notes: c.notes ? truncate(c.notes, 600) : undefined,
      url: this.url("company", c.id),
    });
  }

  contact(c: Contact) {
    return clean({
      id: c.id,
      name: c.name,
      role: c.role,
      email: c.email,
      phone: c.phone,
      linkedin: c.linkedin,
      company: this.company(c.companyId),
      companyId: c.companyId,
      lastContactedAt: c.lastContactedAt,
    });
  }

  project(p: Project & { tasksDone?: number; tasksTotal?: number }) {
    return clean({
      id: p.id,
      name: p.name,
      status: p.status,
      company: this.company(p.companyId),
      companyId: p.companyId,
      dealId: p.dealId,
      start: p.startDate,
      deadline: p.deadline,
      progress: p.tasksTotal ? `${p.tasksDone}/${p.tasksTotal} tasks done` : undefined,
      notes: p.notes ? truncate(p.notes, 600) : undefined,
      url: this.url("project", p.id),
    });
  }

  post(p: ContentPost) {
    return clean({
      id: p.id,
      title: p.title,
      platform: p.platform,
      status: p.status,
      owner: this.member(p.ownerId),
      publishAt: p.publishAt,
      copy: p.copy ? truncate(p.copy, 1200) : undefined,
      assetLinks: p.assetLinks?.length ? p.assetLinks : undefined,
      postedUrl: p.postedUrl,
      url: this.url("content_post", p.id),
    });
  }

  activity(a: Activity) {
    return clean({
      id: a.id,
      type: a.type,
      body: truncate(a.body, 1500),
      by: this.member(a.createdBy),
      at: a.occurredAt,
      company: this.company(a.companyId),
      companyId: a.companyId,
      dealId: a.dealId,
      projectId: a.projectId,
    });
  }

  audit(e: AuditEntry & { children?: { summary: string | null }[] }) {
    return clean({
      id: e.id,
      at: e.createdAt,
      actor: e.actorType === "claude" ? `Claude (connected by ${this.member(e.actorMemberId)})` : this.member(e.actorMemberId),
      tool: e.toolName,
      action: e.action,
      summary: e.summary,
      entity: e.entityType !== "-" ? `${e.entityType}:${e.entityId}` : undefined,
      changes: changedFields(e.before, e.after).map((c) => `${c.field}: ${fmt(c.from)} → ${fmt(c.to)}`),
      alsoDid: e.children?.length ? e.children.map((c) => c.summary) : undefined,
      undone: e.undoneAt ? true : undefined,
    });
  }
}

function fmt(v: unknown) {
  if (v == null || v === "") return "empty";
  if (typeof v === "string") return truncate(v, 80);
  return JSON.stringify(v);
}

function truncate(s: string, n: number) {
  return s.length > n ? `${s.slice(0, n)}…` : s;
}

function clean<T extends Record<string, unknown>>(o: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) {
    if (v === null || v === undefined || (Array.isArray(v) && v.length === 0)) continue;
    out[k] = v;
  }
  return out as Partial<T>;
}

/** The Home screen as data. */
export async function buildOverview(ctx: Ctx) {
  const p = await Presenter.create(ctx);
  const today = ctx.today();
  const [members, taskRows, dealRows, postRows, projectRows, ai] = await Promise.all([
    ctx.members(),
    listTasks(ctx, { doneDays: 14 }),
    ctx.db.select().from(deals).where(isNull(deals.archivedAt)),
    ctx.db.select().from(contentPosts).where(isNull(contentPosts.archivedAt)),
    ctx.db.select().from(projects).where(and(isNull(projects.archivedAt), eq(projects.status, "in progress"))),
    ctx.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.actorType, "claude"), isNull(auditLog.parentId)))
      .orderBy(desc(auditLog.createdAt))
      .limit(5),
  ]);
  const ds = dealRows as Deal[];
  const team = (members as Member[]).map((m) => {
    const g = groupOpenTasks(
      taskRows.filter((t) => t.ownerId === m.id),
      today,
    );
    return {
      member: m.name,
      memberId: m.id,
      you: m.id === ctx.actor.memberId || undefined,
      ...summarize(taskRows, today, m.id),
      overdue: g.overdue.map((t) => p.task(t)),
      today: g.today.map((t) => p.task(t)),
      next7Days: g.week.map((t) => p.task(t)),
      noDateCount: g.noDate.length,
    };
  });
  const unassigned = groupOpenTasks(
    taskRows.filter((t) => !t.ownerId),
    today,
  );
  return {
    today,
    you: (await ctx.me())?.name,
    team,
    unassignedOpen: unassigned.overdue.length + unassigned.today.length + unassigned.week.length + unassigned.later.length + unassigned.noDate.length,
    recentlyDone: recentlyDone(taskRows, 10).map((t) => ({ title: t.title, by: p.member(t.completedBy), at: t.completedAt, id: t.id })),
    pipeline: pipelineSummary(ds, today)
      .filter((s) => s.count > 0)
      .map((s) => ({ stage: s.stage, deals: s.count, valueEur: s.valueEur, overdueNextSteps: s.overdueNextSteps || undefined, stale: s.stale || undefined })),
    dealsNeedingAttention: ds.filter((d) => isNextStepOverdue(d, today) || isStale(d, today)).map((d) => p.deal(d)),
    activeProjects: (projectRows as Project[]).map((x) => p.project(x)),
    upcomingContent: upcomingContent(postRows as ContentPost[], today, 5).map((x) => p.post(x)),
    recentClaudeActions: (ai as AuditEntry[]).map((e) => ({ at: e.createdAt, by: p.member(e.actorMemberId), tool: e.toolName, summary: e.summary })),
  };
}
