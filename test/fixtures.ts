import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import { sql } from "drizzle-orm";
import * as schema from "../src/worker/db/schema";
import { MEMBER_COLORS, type AuditEntry, type Member } from "@shared/types";
import { Ctx, newId } from "../src/worker/services/core";
import { createTask } from "../src/worker/services/tasks";
import { createCompany, createContact } from "../src/worker/services/companies";
import { createDeal } from "../src/worker/services/deals";
import { createProject } from "../src/worker/services/projects";
import { createContentPost } from "../src/worker/services/content";
import { logActivity } from "../src/worker/services/activities";
import { uploadAttachment } from "../src/worker/services/attachments";

export const db = () => drizzle(env.DB, { schema });

function member(name: string, email: string, role: "owner" | "member", i: number, archived = false): Member {
  const now = new Date().toISOString();
  return { id: newId(), createdAt: now, updatedAt: now, createdBy: null, archivedAt: archived ? now : null, name, email, role, color: MEMBER_COLORS[i], avatarUrl: null, prefs: {} };
}

/** A small, known workspace: three members (one removed) and one of everything. */
export async function seed() {
  for (const t of ["audit_log", "notifications", "attachments", "activities", "content_posts", "tasks", "projects", "deals", "contacts", "companies", "members"]) {
    await db().run(sql.raw(`DELETE FROM ${t}`));
  }
  const owner = member("Hannes Knapp", "hannes@example.test", "owner", 0);
  const zaid = member("Zaid Aboobacker", "zaid@example.test", "member", 1);
  const gone = member("Former Member", "former@example.test", "member", 2, true);
  await db().insert(schema.members).values([owner, zaid, gone]);

  const ctx = new Ctx(env, { memberId: owner.id, type: "human", source: "ui" });
  const company = await createCompany(ctx, { name: "Storck", status: "lead" });
  const contact = await createContact(ctx, { companyId: company.id, name: "Julia Brandt" });
  const deal = await createDeal(ctx, { companyId: company.id, title: "Apprentice kart game", stage: "Call booked", valueEur: 40000, nextStep: "Send deck" });
  const project = await createProject(ctx, { name: "Kart game", companyId: company.id });
  const task = await createTask(ctx, { title: "Send Storck deck", companyId: company.id, ownerId: zaid.id });
  const post = await createContentPost(ctx, { title: "Behind the build", platform: "LinkedIn" });
  const activity = await logActivity(ctx, { type: "note", body: "Julia likes the concept.", companyId: company.id });
  const file = new File(["Pitch deck notes\nKart racing for apprentices."], "deck-notes.txt", { type: "text/plain" });
  const attachment = await uploadAttachment(ctx, "company", company.id, file);
  // Fixtures are human actions; Claude tests look only at Claude entries.
  return { owner, zaid, gone, company, contact, deal, project, task, post, activity, attachment };
}

export type Fixtures = Awaited<ReturnType<typeof seed>>;

export async function auditFor(toolName: string): Promise<AuditEntry[]> {
  const { results } = await env.DB.prepare("SELECT * FROM audit_log WHERE tool_name = ? AND parent_id IS NULL ORDER BY created_at DESC, id DESC").bind(toolName).all<Record<string, unknown>>();
  return results.map((r) => ({
    id: r.id,
    actorType: r.actor_type,
    actorMemberId: r.actor_member_id,
    source: r.source,
    toolName: r.tool_name,
    entityType: r.entity_type,
    entityId: r.entity_id,
    action: r.action,
    summary: r.summary,
    before: r.before ? JSON.parse(r.before as string) : null,
    after: r.after ? JSON.parse(r.after as string) : null,
    parentId: r.parent_id,
    undoneAt: r.undone_at,
    undoneBy: r.undone_by,
  })) as AuditEntry[];
}

export async function auditCount() {
  const row = await env.DB.prepare("SELECT count(*) AS n FROM audit_log").first<{ n: number }>();
  return Number(row?.n ?? 0);
}
