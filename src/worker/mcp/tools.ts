import { z } from "zod";
import { and, isNull, sql } from "drizzle-orm";
import { companies } from "../db/schema";
import {
  activityCreate,
  companyCreate,
  companyUpdate,
  contactCreate,
  contactUpdate,
  contentCreate,
  contentUpdate,
  dateStr,
  dealCreate,
  dealUpdate,
  projectCreate,
  projectUpdate,
  taskCreate,
  taskUpdate,
} from "@shared/schemas";
import {
  ACTIVITY_TYPES,
  COMPANY_STATUSES,
  CONTENT_STATUSES,
  DEAL_STAGES,
  PLATFORMS,
  PROJECT_STATUSES,
} from "@shared/types";
import { archiveRow, badInput, isUlid, requireActive, type Ctx } from "../services/core";
import type { EntityTable } from "../db/schema";
import { Presenter, buildOverview } from "../services/present";
import * as tasks from "../services/tasks";
import * as deals from "../services/deals";
import * as cos from "../services/companies";
import * as projects from "../services/projects";
import * as content from "../services/content";
import * as activities from "../services/activities";
import * as audit from "../services/audit";
import * as files from "../services/attachments";
import { search } from "../services/search";

export interface Annotations {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
}

export interface ToolDef<S extends z.ZodObject = z.ZodObject> {
  name: string;
  title: string;
  description: string;
  input: S;
  annotations: Annotations;
  run: (ctx: Ctx, input: z.infer<S>, p: Presenter) => Promise<unknown>;
}

const tool = <S extends z.ZodObject>(def: ToolDef<S>) => def as unknown as ToolDef;

const READ: Annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const WRITE: Annotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const IDEMPOTENT_WRITE: Annotations = { ...WRITE, idempotentHint: true };

const idField = (what: string) => z.string().min(1).describe(`The ${what} id`);
const companyRef = z
  .string()
  .min(1)
  .describe("Company id, or the company name (exact or unique prefix, case does not matter)");

/** Claude often knows a company by name. Accept a name wherever a company id goes. */
export async function resolveCompanyId(ctx: Ctx, ref: string | null | undefined): Promise<string | null | undefined> {
  if (ref === undefined || ref === null) return ref;
  if (isUlid(ref)) return ref;
  const rows = await ctx.db
    .select({ id: companies.id, name: companies.name })
    .from(companies)
    .where(and(isNull(companies.archivedAt), sql`lower(${companies.name}) like lower(${ref + "%"})`));
  const exact = rows.find((r) => r.name.toLowerCase() === ref.toLowerCase());
  if (exact) return exact.id;
  if (rows.length === 1) return rows[0].id;
  if (!rows.length) throw badInput(`No company matches '${ref}'. Use search or create_company first.`);
  throw badInput(`'${ref}' matches several companies: ${rows.map((r) => r.name).join(", ")}. Pass the id.`);
}

const withCompany = async <T extends { companyId?: string | null }>(ctx: Ctx, input: T): Promise<T> =>
  input.companyId === undefined ? input : { ...input, companyId: await resolveCompanyId(ctx, input.companyId) };

const ok = <T>(item: T, extra?: Record<string, unknown>) => ({ ok: true, ...extra, item });

export const TOOLS: ToolDef[] = [
  /* ---------- Orientation ---------- */
  tool({
    name: "whoami",
    title: "Who am I",
    description:
      "Returns the playbrief HQ member you act for, the whole team (ids, names, emails, roles), today's date in Berlin and the app URL. Call this first in a new chat when you need member ids or names.",
    input: z.object({}),
    annotations: READ,
    run: async (ctx) => {
      const me = await ctx.me();
      return {
        you: me && { id: me.id, name: me.name, email: me.email, role: me.role },
        team: (await ctx.members()).map((m) => ({ id: m.id, name: m.name, email: m.email, role: m.role })),
        today: ctx.today(),
        timezone: ctx.env.TIMEZONE,
        appUrl: ctx.env.APP_URL,
        note: "Everything you change is logged under your member name as 'Claude' and can be undone on the AI activity page.",
      };
    },
  }),
  tool({
    name: "get_overview",
    title: "Overview",
    description:
      "The Home screen as data: per member their overdue tasks, tasks due today and in the next 7 days; recently finished tasks; the pipeline per stage (deal count, EUR value, overdue next steps, stale deals); deals needing attention; active projects; the next 5 content posts; the last Claude actions. Use it for stand-ups, 'what is going on' questions and to pick priorities.",
    input: z.object({}),
    annotations: READ,
    run: async (ctx) => buildOverview(ctx),
  }),
  tool({
    name: "search",
    title: "Search",
    description:
      "Find companies, contacts, deals, projects, tasks, content posts and timeline entries by text (substring match on names, titles, notes and bodies). Returns type, id, title, a short subtitle and the app URL for each hit.",
    input: z.object({
      query: z.string().min(1).max(200).describe("Text to look for, for example 'Storck' or 'deck'"),
      perType: z.number().int().min(1).max(25).optional().describe("Max hits per type, default 6"),
    }),
    annotations: READ,
    run: async (ctx, i) => {
      const base = (ctx.env.APP_URL || "").replace(/\/$/, "");
      return (await search(ctx, i.query, i.perType)).map((h) => ({ ...h, url: base + h.url }));
    },
  }),

  /* ---------- Tasks ---------- */
  tool({
    name: "list_tasks",
    title: "List tasks",
    description:
      "List tasks with filters. Without a status it returns open tasks plus tasks finished in the last 30 days. Owner accepts a member id, email or first name ('Zaid'). Use dueTo with status 'open' to find overdue work, for example dueTo = yesterday.",
    input: z.object({
      owner: z.string().optional().describe("Member id, email or first name"),
      status: z.enum(["open", "todo", "doing", "done"]).optional().describe("'open' = todo or doing"),
      dueFrom: dateStr.optional(),
      dueTo: dateStr.optional(),
      companyId: companyRef.optional(),
      dealId: z.string().optional(),
      projectId: z.string().optional(),
      limit: z.number().int().min(1).max(500).optional().describe("Default 100"),
    }),
    annotations: READ,
    run: async (ctx, i, p) => {
      const rows = await tasks.listTasks(ctx, {
        ownerId: i.owner,
        status: i.status,
        dueFrom: i.dueFrom,
        dueTo: i.dueTo,
        companyId: (await resolveCompanyId(ctx, i.companyId)) ?? undefined,
        dealId: i.dealId,
        projectId: i.projectId,
        limit: i.limit ?? 100,
      });
      return { count: rows.length, tasks: rows.map((t) => p.task(t)) };
    },
  }),
  tool({
    name: "create_task",
    title: "Create task",
    description:
      "Create a task. Set ownerId to a member id, email or first name to assign it (for example 'Zaid'); it defaults to the member you act for. The owner gets a notification. Link it to a company (id or name), deal or project when it belongs to one. Dates are YYYY-MM-DD in Berlin time.",
    input: taskCreate.extend({ companyId: companyRef.nullable().optional() }),
    annotations: WRITE,
    run: async (ctx, i, p) => ok(p.task(await tasks.createTask(ctx, await withCompany(ctx, i)))),
  }),
  tool({
    name: "update_task",
    title: "Update task",
    description:
      "Change any field of a task: title, notes, status ('todo', 'doing', 'done'), owner, due date, priority, links or repeat rule. Only the fields you pass change. Pass null to clear a field.",
    input: taskUpdate.extend({ id: idField("task"), companyId: companyRef.nullable().optional() }),
    annotations: IDEMPOTENT_WRITE,
    run: async (ctx, { id, ...patch }, p) => ok(p.task(await tasks.updateTask(ctx, id, await withCompany(ctx, patch)))),
  }),
  tool({
    name: "complete_task",
    title: "Complete task",
    description:
      "Mark a task done. If it repeats, the next occurrence is created and returned as 'next'. Linked companies, deals and projects get a 'task done' timeline entry.",
    input: z.object({ id: idField("task") }),
    annotations: IDEMPOTENT_WRITE,
    run: async (ctx, i, p) => {
      const t = await tasks.completeTask(ctx, i.id);
      return ok(p.task(t), t.next ? { next: p.task(t.next) } : undefined);
    },
  }),
  tool({
    name: "reopen_task",
    title: "Reopen task",
    description: "Set a finished task back to 'todo'.",
    input: z.object({ id: idField("task") }),
    annotations: IDEMPOTENT_WRITE,
    run: async (ctx, i, p) => ok(p.task(await tasks.reopenTask(ctx, i.id))),
  }),
  tool({
    name: "archive_task",
    title: "Archive task",
    description: "Archive a task that is no longer needed. Archived tasks disappear from lists but stay in the database and can be restored with undo_action.",
    input: z.object({ id: idField("task") }),
    annotations: IDEMPOTENT_WRITE,
    run: async (ctx, i, p) => ok(p.task(await tasks.archiveTask(ctx, i.id))),
  }),

  /* ---------- Deals ---------- */
  tool({
    name: "list_deals",
    title: "List deals",
    description: `List deals in the sales pipeline. Stages in order: ${DEAL_STAGES.join(" → ")}. Results flag overdue next steps and stale deals (no activity for 7+ days).`,
    input: z.object({
      stage: z.enum(DEAL_STAGES).optional(),
      owner: z.string().optional().describe("Member id, email or first name"),
      companyId: companyRef.optional(),
      openOnly: z.boolean().optional().describe("Leave out Won and Lost deals"),
    }),
    annotations: READ,
    run: async (ctx, i, p) => {
      const rows = await deals.listDeals(ctx, {
        stage: i.stage,
        ownerId: i.owner,
        companyId: (await resolveCompanyId(ctx, i.companyId)) ?? undefined,
        includeClosed: !i.openOnly,
      });
      return { count: rows.length, deals: rows.map((d) => p.deal(d)) };
    },
  }),
  tool({
    name: "get_deal",
    title: "Get deal",
    description: "One deal with its company, its timeline (newest first) and its tasks.",
    input: z.object({ id: idField("deal") }),
    annotations: READ,
    run: async (ctx, i, p) => {
      const d = await deals.getDeal(ctx, i.id);
      return {
        ...p.deal(d),
        companyDetails: d.company ? p.companyRow(d.company) : undefined,
        tasks: d.tasks.map((t) => p.task(t)),
        timeline: d.activities.map((a) => p.activity(a)),
      };
    },
  }),
  tool({
    name: "create_deal",
    title: "Create deal",
    description:
      "Add a deal to the pipeline. Link it to a company (id or name; create the company first if needed). valueEur is whole euros. Owner defaults to the member you act for.",
    input: dealCreate.extend({ companyId: companyRef.nullable().optional() }),
    annotations: WRITE,
    run: async (ctx, i, p) => ok(p.deal(await deals.createDeal(ctx, await withCompany(ctx, i)))),
  }),
  tool({
    name: "update_deal",
    title: "Update deal",
    description: "Change deal fields: title, value, offer, owner, expected close, next step and its due date. Use move_deal_stage to change the stage.",
    input: dealUpdate.omit({ stage: true }).extend({ id: idField("deal"), companyId: companyRef.nullable().optional() }),
    annotations: IDEMPOTENT_WRITE,
    run: async (ctx, { id, ...patch }, p) => ok(p.deal(await deals.updateDeal(ctx, id, await withCompany(ctx, patch)))),
  }),
  tool({
    name: "move_deal_stage",
    title: "Move deal stage",
    description: `Move a deal to another stage (${DEAL_STAGES.join(", ")}). Writes a 'stage change' timeline entry. Moving to 'Lost' needs a short lostReason; moving to 'Won' marks the company as an active client.`,
    input: z.object({
      id: idField("deal"),
      stage: z.enum(DEAL_STAGES),
      lostReason: z.string().max(1000).optional().describe("Required for 'Lost': one short sentence"),
    }),
    annotations: IDEMPOTENT_WRITE,
    run: async (ctx, i, p) => ok(p.deal(await deals.moveDealStage(ctx, i.id, i.stage, i.lostReason))),
  }),

  /* ---------- Companies and contacts ---------- */
  tool({
    name: "list_companies",
    title: "List companies",
    description: `List companies (clients and leads) with open deal count and value, open task count and last contact date. Statuses: ${COMPANY_STATUSES.join(", ")}.`,
    input: z.object({
      status: z.enum(COMPANY_STATUSES).optional(),
      query: z.string().max(200).optional().describe("Filter by name, website or industry"),
    }),
    annotations: READ,
    run: async (ctx, i, p) => {
      const rows = await cos.listCompanies(ctx, { status: i.status, q: i.query });
      return { count: rows.length, companies: rows.map((c) => p.companyRow(c)) };
    },
  }),
  tool({
    name: "get_company",
    title: "Get company",
    description:
      "Everything about one company: key facts, contacts, deals, projects, open tasks, the last 20 timeline entries and attached files. Pass the id or the name.",
    input: z.object({ company: companyRef }),
    annotations: READ,
    run: async (ctx, i, p) => {
      const c = await cos.getCompany(ctx, (await resolveCompanyId(ctx, i.company))!);
      return {
        ...p.companyRow({ ...c, openTasks: c.openTasks.length }),
        contacts: c.contacts.map((x) => p.contact(x)),
        deals: c.deals.map((d) => p.deal(d)),
        projects: c.projects.map((x) => p.project(x)),
        openTasks: c.openTasks.map((t) => p.task(t)),
        timeline: c.activities.map((a) => p.activity(a)),
        files: c.attachments.map((a) => ({ id: a.id, fileName: a.fileName, size: a.size, addedAt: a.createdAt })),
      };
    },
  }),
  tool({
    name: "create_company",
    title: "Create company",
    description: "Add a company (a lead or client). Names are unique. Status defaults to 'lead'.",
    input: companyCreate,
    annotations: WRITE,
    run: async (ctx, i, p) => ok(p.companyRow(await cos.createCompany(ctx, i))),
  }),
  tool({
    name: "update_company",
    title: "Update company",
    description: "Change company fields such as status, website, industry, size, source or notes.",
    input: companyUpdate.extend({ company: companyRef }),
    annotations: IDEMPOTENT_WRITE,
    run: async (ctx, { company, ...patch }, p) =>
      ok(p.companyRow(await cos.updateCompany(ctx, (await resolveCompanyId(ctx, company))!, patch))),
  }),
  tool({
    name: "create_contact",
    title: "Create contact",
    description: "Add a person at a company: name, role, email, phone, LinkedIn URL.",
    input: contactCreate.extend({ companyId: companyRef.nullable().optional() }),
    annotations: WRITE,
    run: async (ctx, i, p) => ok(p.contact(await cos.createContact(ctx, await withCompany(ctx, i)))),
  }),
  tool({
    name: "update_contact",
    title: "Update contact",
    description: "Change a contact's fields. lastContactedAt is an ISO date.",
    input: contactUpdate.extend({ id: idField("contact"), companyId: companyRef.nullable().optional() }),
    annotations: IDEMPOTENT_WRITE,
    run: async (ctx, { id, ...patch }, p) => ok(p.contact(await cos.updateContact(ctx, id, await withCompany(ctx, patch)))),
  }),

  /* ---------- Projects ---------- */
  tool({
    name: "list_projects",
    title: "List projects",
    description: `List delivery projects with client, deadline and progress (done tasks / all tasks). Statuses: ${PROJECT_STATUSES.join(", ")}.`,
    input: z.object({ status: z.enum(PROJECT_STATUSES).optional(), companyId: companyRef.optional() }),
    annotations: READ,
    run: async (ctx, i, p) => {
      const rows = await projects.listProjects(ctx, { status: i.status, companyId: (await resolveCompanyId(ctx, i.companyId)) ?? undefined });
      return { count: rows.length, projects: rows.map((x) => p.project(x)) };
    },
  }),
  tool({
    name: "get_project",
    title: "Get project",
    description: "One project with its client, deal, all tasks and its timeline.",
    input: z.object({ id: idField("project") }),
    annotations: READ,
    run: async (ctx, i, p) => {
      const x = await projects.getProject(ctx, i.id);
      return {
        ...p.project({ ...x, tasksDone: x.tasks.filter((t) => t.status === "done").length, tasksTotal: x.tasks.length }),
        deal: x.deal ? p.deal(x.deal) : undefined,
        tasks: x.tasks.map((t) => p.task(t)),
        timeline: x.activities.map((a) => p.activity(a)),
      };
    },
  }),
  tool({
    name: "create_project",
    title: "Create project",
    description: "Start a delivery project, optionally linked to a company (id or name) and the deal it came from.",
    input: projectCreate.extend({ companyId: companyRef.nullable().optional() }),
    annotations: WRITE,
    run: async (ctx, i, p) => ok(p.project(await projects.createProject(ctx, await withCompany(ctx, i)))),
  }),
  tool({
    name: "update_project",
    title: "Update project",
    description: "Change project fields: name, status, start, deadline, notes, links.",
    input: projectUpdate.extend({ id: idField("project"), companyId: companyRef.nullable().optional() }),
    annotations: IDEMPOTENT_WRITE,
    run: async (ctx, { id, ...patch }, p) => ok(p.project(await projects.updateProject(ctx, id, await withCompany(ctx, patch)))),
  }),

  /* ---------- Content ---------- */
  tool({
    name: "list_content",
    title: "List content posts",
    description: `List social media posts, ordered by publish date. Platforms: ${PLATFORMS.join(", ")}. Statuses: ${CONTENT_STATUSES.join(", ")}.`,
    input: z.object({
      from: dateStr.optional().describe("Publish date from (inclusive)"),
      to: dateStr.optional().describe("Publish date to (inclusive)"),
      status: z.enum(CONTENT_STATUSES).optional(),
      platform: z.enum(PLATFORMS).optional(),
      owner: z.string().optional(),
    }),
    annotations: READ,
    run: async (ctx, i, p) => {
      const rows = await content.listContent(ctx, { ...i, ownerId: i.owner });
      return { count: rows.length, posts: rows.map((x) => p.post(x)) };
    },
  }),
  tool({
    name: "create_content_post",
    title: "Create content post",
    description:
      "Plan a social media post. publishAt is local Berlin time (YYYY-MM-DD or YYYY-MM-DDTHH:mm). With a publish date and no status it becomes 'scheduled'. The owner gets reminders the day before and on the day.",
    input: contentCreate,
    annotations: WRITE,
    run: async (ctx, i, p) => ok(p.post(await content.createContentPost(ctx, i))),
  }),
  tool({
    name: "update_content_post",
    title: "Update content post",
    description: "Change a post: copy, status, platform, owner, publish time, asset links. Setting postedUrl marks it 'posted'.",
    input: contentUpdate.extend({ id: idField("post") }),
    annotations: IDEMPOTENT_WRITE,
    run: async (ctx, { id, ...patch }, p) => ok(p.post(await content.updateContentPost(ctx, id, patch))),
  }),

  /* ---------- Timeline ---------- */
  tool({
    name: "log_activity",
    title: "Log activity",
    description:
      "Add an entry to a timeline: a note, call, email or meeting. Link it to a company (id or name), deal and/or project. Write the body as a clear summary a teammate can read in 10 seconds. Logging on a deal resets its stale timer.",
    input: z.object({
      type: activityCreate.shape.type,
      body: activityCreate.shape.body,
      companyId: companyRef.nullable().optional(),
      dealId: z.string().nullable().optional(),
      projectId: z.string().nullable().optional(),
      occurredAt: z.string().optional().describe("ISO date or date-time. Defaults to now."),
    }),
    annotations: WRITE,
    run: async (ctx, i, p) => {
      const input = await withCompany(ctx, i as typeof i & { type: "note" | "call" | "email" | "meeting"; body: string });
      if (!input.companyId && !input.dealId && !input.projectId) throw badInput("Link the activity to a company, deal or project");
      return ok(p.activity(await activities.logActivity(ctx, input)));
    },
  }),
  tool({
    name: "list_activities",
    title: "List activities",
    description: `Timeline entries, newest first. Types: ${ACTIVITY_TYPES.join(", ")}.`,
    input: z.object({
      companyId: companyRef.optional(),
      dealId: z.string().optional(),
      projectId: z.string().optional(),
      type: z.enum(ACTIVITY_TYPES).optional(),
      limit: z.number().int().min(1).max(200).optional().describe("Default 30"),
    }),
    annotations: READ,
    run: async (ctx, i, p) => {
      const rows = await activities.listActivities(ctx, { ...i, companyId: (await resolveCompanyId(ctx, i.companyId)) ?? undefined, limit: i.limit ?? 30 });
      return { count: rows.length, activities: rows.map((a) => p.activity(a)) };
    },
  }),

  /* ---------- Archive ---------- */
  tool({
    name: "archive_item",
    title: "Archive item",
    description:
      "Archive a deal, company, contact, project, content post or timeline entry (use archive_task for tasks). Nothing is deleted: archived items are hidden and can be restored with undo_action.",
    input: z.object({
      type: z.enum(["deal", "company", "contact", "project", "content_post", "activity"]),
      id: z.string().min(1),
    }),
    annotations: IDEMPOTENT_WRITE,
    run: async (ctx, i) => {
      const row = await requireActive<{ archivedAt: string | null; title?: string; name?: string; body?: string }>(ctx, i.type as EntityTable, i.id);
      const label = row.title ?? row.name ?? row.body?.slice(0, 60) ?? i.id;
      await archiveRow(ctx, i.type as EntityTable, i.id, `Archived ${i.type.replace("_", " ")} '${label}'`);
      return { ok: true, archived: { type: i.type, id: i.id, label } };
    },
  }),

  /* ---------- Audit ---------- */
  tool({
    name: "list_ai_activity",
    title: "List AI activity",
    description:
      "What Claude did in playbrief HQ (across all members' Claude sessions), newest first: tool, summary, changed fields and side effects. Use it to find the auditId for undo_action.",
    input: z.object({
      member: z.string().optional().describe("Only actions from this member's Claude (id, email or first name)"),
      tool: z.string().optional().describe("Only this tool, for example 'create_task'"),
      writesOnly: z.boolean().optional().describe("Leave out read-only calls. Default true."),
      limit: z.number().int().min(1).max(100).optional().describe("Default 20"),
    }),
    annotations: READ,
    run: async (ctx, i, p) => {
      const { resolveMemberId } = await import("../services/core");
      const memberId = i.member ? ((await resolveMemberId(ctx, i.member)) ?? undefined) : undefined;
      const rows = await audit.listAudit(ctx, { actorType: "claude", memberId, toolName: i.tool, writesOnly: i.writesOnly ?? true, limit: i.limit ?? 20 });
      return { count: rows.length, actions: rows.map((e) => ({ auditId: e.id, ...p.audit(e) })) };
    },
  }),
  tool({
    name: "undo_action",
    title: "Undo action",
    description:
      "Revert one earlier Claude action (and its side effects) by its auditId from list_ai_activity. Created items are archived; changed fields go back to their old values unless someone changed them again since.",
    input: z.object({ auditId: z.string().min(1) }),
    annotations: { ...WRITE, destructiveHint: true },
    run: async (ctx, i) => audit.undoAction(ctx, i.auditId, { onlyClaude: true }),
  }),

  /* ---------- Files ---------- */
  tool({
    name: "list_attachments",
    title: "List attachments",
    description: "Files (pitch decks, briefs, contracts) attached to a company, deal or project.",
    input: z.object({
      entityType: z.enum(["company", "deal", "project"]).optional(),
      entityId: z.string().optional().describe("Company id (or name when entityType is 'company'), deal id or project id"),
    }),
    annotations: READ,
    run: async (ctx, i) => {
      const entityId = i.entityType === "company" && i.entityId ? ((await resolveCompanyId(ctx, i.entityId)) ?? undefined) : i.entityId;
      const rows = await files.listAttachments(ctx, { entityType: i.entityType, entityId });
      return rows.map((a) => ({ id: a.id, fileName: a.fileName, contentType: a.contentType, size: a.size, entityType: a.entityType, entityId: a.entityId, addedAt: a.createdAt }));
    },
  }),
  tool({
    name: "get_attachment_text",
    title: "Get attachment text",
    description: "The text of an attached file. Works for text, markdown, CSV and JSON files, and for PDF and DOCX through text extraction. Long files are cut at 100,000 characters.",
    input: z.object({ id: idField("attachment") }),
    annotations: READ,
    run: async (ctx, i) => files.getAttachmentText(ctx, i.id),
  }),
];

export const TOOL_BY_NAME = new Map(TOOLS.map((t) => [t.name, t]));
