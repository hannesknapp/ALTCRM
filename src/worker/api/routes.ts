import { Hono } from "hono";
import { drizzle } from "drizzle-orm/d1";
import { z, ZodError } from "zod";
import * as schema from "../db/schema";
import type { EntityTable } from "../db/schema";
import {
  activityCreate,
  companyCreate,
  companyUpdate,
  contactCreate,
  contactUpdate,
  contentCreate,
  contentUpdate,
  dealCreate,
  dealStageMove,
  dealUpdate,
  memberInvite,
  profileUpdate,
  projectCreate,
  projectUpdate,
  taskCreate,
  taskUpdate,
} from "@shared/schemas";
import { ACTIVITY_TYPES, COMPANY_STATUSES, CONTENT_STATUSES, DEAL_STAGES, PROJECT_STATUSES, TASK_STATUSES, type Member } from "@shared/types";
import { AppError, Ctx, hardDelete } from "../services/core";
import { identify, isDev, loadMember } from "../auth/access";
import * as tasks from "../services/tasks";
import * as deals from "../services/deals";
import * as companies from "../services/companies";
import * as projects from "../services/projects";
import * as content from "../services/content";
import * as activities from "../services/activities";
import * as audit from "../services/audit";
import * as members from "../services/members";
import * as attachments from "../services/attachments";
import { search } from "../services/search";
import { buildOverview } from "../services/present";

type AppEnv = { Bindings: Env; Variables: { member: Member; ctx: Ctx } };

export const api = new Hono<AppEnv>().basePath("/api");

api.onError((err, c) => {
  if (err instanceof ZodError) {
    return c.json({ error: err.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; "), issues: err.issues }, 400);
  }
  if (err instanceof AppError) return c.json({ error: err.message, code: err.code }, err.status);
  console.error(err);
  return c.json({ error: "Something went wrong" }, 500);
});

api.use("*", async (c, next) => {
  const who = await identify(c.req.raw, c.env);
  if (!who) return c.json({ error: "Not signed in", code: "unauthenticated" }, 401);
  const member = await loadMember(c.env, drizzle(c.env.DB, { schema }), who.email);
  if (!member) return c.json({ error: `${who.email} is not a member of playbrief HQ`, code: "not_member" }, 403);
  // CSRF guard: browsers always send Origin on cross-site writes.
  if (c.req.method !== "GET" && c.req.method !== "HEAD") {
    const origin = c.req.header("Origin");
    if (origin && new URL(origin).host !== new URL(c.req.url).host) return c.json({ error: "Bad origin" }, 403);
  }
  const ctx = new Ctx(c.env, { memberId: member.id, type: "human", source: "ui" }, (p) => c.executionCtx.waitUntil(p));
  c.set("member", member);
  c.set("ctx", ctx);
  await next();
  await ctx.flush();
});

const q = (c: { req: { query: (k: string) => string | undefined } }, k: string) => c.req.query(k) || undefined;
const body = async <T extends z.ZodTypeAny>(c: { req: { json: () => Promise<unknown> } }, s: T): Promise<z.infer<T>> =>
  s.parse(await c.req.json().catch(() => ({})));
const oneOf = <T extends readonly string[]>(list: T, v: string | undefined) =>
  v && (list as readonly string[]).includes(v) ? (v as T[number]) : undefined;

/* ---------- Me and members ---------- */

api.get("/me", async (c) => {
  const ctx = c.get("ctx");
  return c.json({
    member: c.get("member"),
    members: await members.listMembers(ctx, true),
    devMode: isDev(c.env),
    accessSync: members.accessSyncConfigured(c.env),
    mcpUrl: c.env.MCP_RESOURCE,
    appUrl: c.env.APP_URL,
    timezone: c.env.TIMEZONE,
  });
});

api.patch("/me", async (c) => c.json(await members.updateProfile(c.get("ctx"), await body(c, profileUpdate))));
api.get("/members", async (c) => c.json(await members.listMembers(c.get("ctx"), true)));
api.post("/members", async (c) => c.json(await members.inviteMember(c.get("ctx"), await body(c, memberInvite))));
api.delete("/members/:id", async (c) => c.json(await members.removeMember(c.get("ctx"), c.req.param("id"))));
api.post("/members/sync-access", async (c) => {
  const ctx = c.get("ctx");
  await ctx.requireOwner();
  return c.json(await members.syncAccessPolicy(ctx));
});

/* ---------- Tasks ---------- */

api.get("/tasks", async (c) =>
  c.json(
    await tasks.listTasks(c.get("ctx"), {
      ownerId: q(c, "owner"),
      status: q(c, "status") === "open" ? "open" : oneOf(TASK_STATUSES, q(c, "status")),
      dueFrom: q(c, "dueFrom"),
      dueTo: q(c, "dueTo"),
      companyId: q(c, "companyId"),
      dealId: q(c, "dealId"),
      projectId: q(c, "projectId"),
      doneDays: q(c, "doneDays") ? Number(q(c, "doneDays")) : undefined,
    }),
  ),
);
api.post("/tasks", async (c) => c.json(await tasks.createTask(c.get("ctx"), await body(c, taskCreate))));
api.get("/tasks/:id", async (c) => c.json(await tasks.getTask(c.get("ctx"), c.req.param("id"))));
api.patch("/tasks/:id", async (c) => c.json(await tasks.updateTask(c.get("ctx"), c.req.param("id"), await body(c, taskUpdate))));
api.post("/tasks/:id/complete", async (c) => c.json(await tasks.completeTask(c.get("ctx"), c.req.param("id"))));
api.post("/tasks/:id/reopen", async (c) => c.json(await tasks.reopenTask(c.get("ctx"), c.req.param("id"))));
api.post("/tasks/:id/archive", async (c) => c.json(await tasks.archiveTask(c.get("ctx"), c.req.param("id"))));

/* ---------- Deals ---------- */

api.get("/deals", async (c) =>
  c.json(
    await deals.listDeals(c.get("ctx"), {
      stage: oneOf(DEAL_STAGES, q(c, "stage")),
      ownerId: q(c, "owner"),
      companyId: q(c, "companyId"),
    }),
  ),
);
api.post("/deals", async (c) => c.json(await deals.createDeal(c.get("ctx"), await body(c, dealCreate))));
api.get("/deals/:id", async (c) => c.json(await deals.getDeal(c.get("ctx"), c.req.param("id"))));
api.patch("/deals/:id", async (c) => c.json(await deals.updateDeal(c.get("ctx"), c.req.param("id"), await body(c, dealUpdate))));
api.post("/deals/:id/stage", async (c) => {
  const { stage, lostReason } = await body(c, dealStageMove);
  return c.json(await deals.moveDealStage(c.get("ctx"), c.req.param("id"), stage, lostReason));
});
api.post("/deals/:id/archive", async (c) => c.json(await deals.archiveDeal(c.get("ctx"), c.req.param("id"))));

/* ---------- Companies and contacts ---------- */

api.get("/companies", async (c) =>
  c.json(await companies.listCompanies(c.get("ctx"), { status: oneOf(COMPANY_STATUSES, q(c, "status")), q: q(c, "q") })),
);
api.post("/companies", async (c) => c.json(await companies.createCompany(c.get("ctx"), await body(c, companyCreate))));
api.get("/companies/:id", async (c) => c.json(await companies.getCompany(c.get("ctx"), c.req.param("id"))));
api.patch("/companies/:id", async (c) => c.json(await companies.updateCompany(c.get("ctx"), c.req.param("id"), await body(c, companyUpdate))));
api.post("/companies/:id/archive", async (c) => c.json(await companies.archiveCompany(c.get("ctx"), c.req.param("id"))));

api.get("/contacts", async (c) => c.json(await companies.listContacts(c.get("ctx"), q(c, "companyId"))));
api.post("/contacts", async (c) => c.json(await companies.createContact(c.get("ctx"), await body(c, contactCreate))));
api.patch("/contacts/:id", async (c) => c.json(await companies.updateContact(c.get("ctx"), c.req.param("id"), await body(c, contactUpdate))));
api.post("/contacts/:id/archive", async (c) => c.json(await companies.archiveContact(c.get("ctx"), c.req.param("id"))));

/* ---------- Projects ---------- */

api.get("/projects", async (c) =>
  c.json(await projects.listProjects(c.get("ctx"), { status: oneOf(PROJECT_STATUSES, q(c, "status")), companyId: q(c, "companyId") })),
);
api.post("/projects", async (c) => c.json(await projects.createProject(c.get("ctx"), await body(c, projectCreate))));
api.get("/projects/:id", async (c) => c.json(await projects.getProject(c.get("ctx"), c.req.param("id"))));
api.patch("/projects/:id", async (c) => c.json(await projects.updateProject(c.get("ctx"), c.req.param("id"), await body(c, projectUpdate))));
api.post("/projects/:id/archive", async (c) => c.json(await projects.archiveProject(c.get("ctx"), c.req.param("id"))));

/* ---------- Content ---------- */

api.get("/content", async (c) =>
  c.json(await content.listContent(c.get("ctx"), { from: q(c, "from"), to: q(c, "to"), status: oneOf(CONTENT_STATUSES, q(c, "status")) })),
);
api.post("/content", async (c) => c.json(await content.createContentPost(c.get("ctx"), await body(c, contentCreate))));
api.patch("/content/:id", async (c) => c.json(await content.updateContentPost(c.get("ctx"), c.req.param("id"), await body(c, contentUpdate))));
api.post("/content/:id/archive", async (c) => c.json(await content.archiveContentPost(c.get("ctx"), c.req.param("id"))));

/* ---------- Timeline ---------- */

api.get("/activities", async (c) =>
  c.json(
    await activities.listActivities(c.get("ctx"), {
      companyId: q(c, "companyId"),
      dealId: q(c, "dealId"),
      projectId: q(c, "projectId"),
      type: oneOf(ACTIVITY_TYPES, q(c, "type")),
      before: q(c, "before"),
      limit: q(c, "limit") ? Number(q(c, "limit")) : undefined,
    }),
  ),
);
api.post("/activities", async (c) => c.json(await activities.logActivity(c.get("ctx"), await body(c, activityCreate))));
api.post("/activities/:id/archive", async (c) => {
  const ctx = c.get("ctx");
  const { archiveRow, requireActive } = await import("../services/core");
  const a = await requireActive<{ body: string; archivedAt: string | null }>(ctx, "activity", c.req.param("id"), "Activity");
  return c.json(await archiveRow(ctx, "activity", c.req.param("id"), `Removed timeline entry '${a.body.slice(0, 60)}'`));
});

/* ---------- Files ---------- */

api.get("/attachments", async (c) =>
  c.json(await attachments.listAttachments(c.get("ctx"), { entityType: q(c, "entityType"), entityId: q(c, "entityId") })),
);
api.post("/attachments", async (c) => {
  const form = await c.req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new AppError(400, "Choose a file to upload");
  return c.json(await attachments.uploadAttachment(c.get("ctx"), String(form.get("entityType")), String(form.get("entityId")), file));
});
api.get("/attachments/:id/download", async (c) => {
  const { attachment, object } = await attachments.getAttachmentObject(c.get("ctx"), c.req.param("id"));
  return new Response(object.body, {
    headers: {
      "Content-Type": attachment.contentType ?? "application/octet-stream",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(attachment.fileName)}`,
    },
  });
});
api.post("/attachments/:id/archive", async (c) => c.json(await attachments.archiveAttachment(c.get("ctx"), c.req.param("id"))));

/* ---------- AI activity and audit ---------- */

api.get("/audit", async (c) =>
  c.json(
    await audit.listAudit(c.get("ctx"), {
      actorType: (oneOf(["human", "claude", "system"] as const, q(c, "actor")) ?? "claude") as "claude",
      memberId: q(c, "member"),
      toolName: q(c, "tool"),
      writesOnly: q(c, "writes") === "1",
      before: q(c, "before"),
      limit: q(c, "limit") ? Number(q(c, "limit")) : undefined,
    }),
  ),
);
api.get("/audit/stats", async (c) => c.json(await audit.auditStats(c.get("ctx"))));
api.get("/audit/entity/:type/:id", async (c) => c.json(await audit.getAuditForEntity(c.get("ctx"), c.req.param("type"), c.req.param("id"))));
api.post("/audit/:id/undo", async (c) => c.json(await audit.undoAction(c.get("ctx"), c.req.param("id"))));

/* ---------- Notifications, search, overview ---------- */

api.get("/notifications", async (c) => c.json(await members.listNotifications(c.get("ctx"))));
api.post("/notifications/read", async (c) => {
  const { id } = await body(c, z.object({ id: z.string().optional() }));
  await members.markNotificationsRead(c.get("ctx"), id);
  return c.json({ ok: true });
});
api.get("/search", async (c) => c.json(await search(c.get("ctx"), q(c, "q") ?? "")));
api.get("/overview", async (c) => c.json(await buildOverview(c.get("ctx"))));

/* ---------- Owner only: delete for good ---------- */

const DELETABLE: Record<string, EntityTable> = {
  tasks: "task",
  deals: "deal",
  companies: "company",
  contacts: "contact",
  projects: "project",
  content: "content_post",
  activities: "activity",
};
api.delete("/:collection/:id", async (c) => {
  const type = DELETABLE[c.req.param("collection")];
  if (!type) throw new AppError(404, "Not found");
  await hardDelete(c.get("ctx"), type, c.req.param("id"));
  return c.json({ ok: true });
});

/* ---------- Live sync ---------- */

api.get("/live", async (c) => {
  if (c.req.header("Upgrade") !== "websocket") return c.json({ error: "Expected a WebSocket" }, 426);
  const stub = c.env.WORKSPACE.get(c.env.WORKSPACE.idFromName("main"));
  const headers = new Headers(c.req.raw.headers);
  headers.set("x-member-id", c.get("member").id);
  return stub.fetch(new Request(c.req.raw.url, { headers }));
});
