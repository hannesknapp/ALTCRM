/* eslint-disable @typescript-eslint/no-explicit-any */
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import { and, eq, isNull } from "drizzle-orm";
import { ulid } from "ulid";
import * as schema from "../db/schema";
import { tables, type EntityTable } from "../db/schema";
import { todayIn } from "@shared/dates";
import type { ActorType, EntityType, LiveMessage, Member, NotificationType, Source } from "@shared/types";

export type DB = DrizzleD1Database<typeof schema>;

export interface Actor {
  memberId: string | null;
  type: ActorType;
  source: Source;
  toolName?: string | null;
}

export class AppError extends Error {
  constructor(
    public status: 400 | 401 | 403 | 404 | 409 | 500,
    message: string,
    public code = "error",
  ) {
    super(message);
  }
}
export const notFound = (what: string) => new AppError(404, `${what} not found`, "not_found");
export const badInput = (msg: string) => new AppError(400, msg, "bad_input");
export const forbidden = (msg = "Only the owner can do this") => new AppError(403, msg, "forbidden");

export const newId = () => ulid();
export const isUlid = (s: string) => /^[0-9A-HJKMNP-TV-Z]{26}$/i.test(s);

/**
 * Everything a service call needs: the database, the acting member and a record of what changed.
 * One Ctx is one user action (one API request or one MCP tool call). The first audit entry written
 * becomes the root; later entries in the same Ctx are its children, so undo reverts them together.
 */
export class Ctx {
  readonly db: DB;
  rootAuditId: string | null = null;
  readonly changed = new Set<EntityType>();
  readonly notified = new Map<string, string>();
  private memberCache: Member[] | null = null;

  constructor(
    readonly env: Env,
    readonly actor: Actor,
    readonly waitUntil?: (p: Promise<unknown>) => void,
  ) {
    this.db = drizzle(env.DB, { schema });
  }

  now() {
    return new Date().toISOString();
  }

  today() {
    return todayIn(this.env.TIMEZONE || "Europe/Berlin");
  }

  async members(): Promise<Member[]> {
    if (!this.memberCache) {
      this.memberCache = (await this.db.select().from(schema.members).where(isNull(schema.members.archivedAt))) as Member[];
    }
    return this.memberCache;
  }

  async me(): Promise<Member | null> {
    if (!this.actor.memberId) return null;
    return (await this.members()).find((m) => m.id === this.actor.memberId) ?? null;
  }

  async requireOwner() {
    const me = await this.me();
    if (me?.role !== "owner") throw forbidden();
  }

  async audit(e: {
    entityType: string;
    entityId: string;
    action: string;
    summary: string;
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
  }): Promise<string> {
    const id = newId();
    const now = this.now();
    await this.db.insert(schema.auditLog).values({
      id,
      createdAt: now,
      updatedAt: now,
      createdBy: this.actor.memberId,
      archivedAt: null,
      actorType: this.actor.type,
      actorMemberId: this.actor.memberId,
      source: this.actor.source,
      toolName: this.actor.toolName ?? null,
      entityType: e.entityType,
      entityId: e.entityId,
      action: e.action,
      summary: e.summary,
      before: e.before ?? null,
      after: e.after ?? null,
      parentId: this.rootAuditId,
      undoneAt: null,
      undoneBy: null,
    });
    if (!this.rootAuditId) this.rootAuditId = id;
    if (e.action !== "read") this.changed.add(e.entityType as EntityType);
    return id;
  }

  /** Push what changed to every open browser through the workspace Durable Object. */
  async flush() {
    const messages: LiveMessage[] = [];
    if (this.changed.size) {
      this.changed.add("member"); // cheap: keeps presence and counts fresh
      messages.push({
        type: "change",
        entities: [...this.changed],
        actorMemberId: this.actor.memberId,
        actorType: this.actor.type,
      });
    }
    for (const [memberId, title] of this.notified) {
      messages.push({ type: "notification", memberIds: [memberId], title });
    }
    if (!messages.length) return;
    this.changed.clear();
    this.notified.clear();
    const p = broadcast(this.env, messages).catch((err) => console.error("broadcast failed", err));
    if (this.waitUntil) this.waitUntil(p);
    else await p;
  }
}

export async function broadcast(env: Env, messages: LiveMessage[]) {
  if (!env.WORKSPACE) return;
  const stub = env.WORKSPACE.get(env.WORKSPACE.idFromName("main"));
  await stub.broadcast(messages);
}

const tableOf = (type: EntityTable): any => tables[type];

export async function getRow<T>(ctx: Ctx, type: EntityTable, id: string): Promise<T | null> {
  const t = tableOf(type);
  const rows = await ctx.db.select().from(t).where(eq(t.id, id)).limit(1);
  return (rows[0] as T) ?? null;
}

export async function requireRow<T>(ctx: Ctx, type: EntityTable, id: string, label?: string): Promise<T> {
  const row = await getRow<T>(ctx, type, id);
  if (!row) throw notFound(label ?? type);
  return row;
}

export async function requireActive<T extends { archivedAt: string | null }>(ctx: Ctx, type: EntityTable, id: string, label?: string): Promise<T> {
  const row = await requireRow<T>(ctx, type, id, label);
  if (row.archivedAt) throw notFound(label ?? type);
  return row;
}

/** Insert a row with the standard columns filled in and write the audit entry. */
export async function insertRow<T>(
  ctx: Ctx,
  type: EntityTable,
  values: Record<string, unknown>,
  summary: string,
  opts: { audit?: boolean } = {},
): Promise<T> {
  const now = ctx.now();
  const row = {
    id: newId(),
    createdAt: now,
    updatedAt: now,
    createdBy: ctx.actor.memberId,
    archivedAt: null,
    ...values,
  };
  const t = tableOf(type);
  const [inserted] = (await ctx.db.insert(t).values(row).returning()) as Record<string, unknown>[];
  if (opts.audit !== false) {
    await ctx.audit({ entityType: type, entityId: row.id, action: "create", summary, before: null, after: inserted });
  } else {
    ctx.changed.add(type as EntityType);
  }
  return inserted as T;
}

function sameValue(a: unknown, b: unknown) {
  if (a === b) return true;
  if (a == null && b == null) return true;
  if (typeof a === "object" || typeof b === "object") return JSON.stringify(a) === JSON.stringify(b);
  return false;
}

/** Apply only the fields that really change, then audit before and after. Returns the fresh row. */
export async function updateRow<T>(
  ctx: Ctx,
  type: EntityTable,
  id: string,
  patch: Record<string, unknown>,
  summary: string | ((before: T) => string),
  action = "update",
): Promise<T> {
  const before = await requireRow<Record<string, unknown>>(ctx, type, id);
  const changes: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    if (!sameValue(before[k], v)) changes[k] = v;
  }
  if (!Object.keys(changes).length) return before as T;
  const t = tableOf(type);
  const [after] = (await ctx.db
    .update(t)
    .set({ ...changes, updatedAt: ctx.now() })
    .where(eq(t.id, id))
    .returning()) as Record<string, unknown>[];
  await ctx.audit({
    entityType: type,
    entityId: id,
    action,
    summary: typeof summary === "function" ? summary(before as T) : summary,
    before,
    after,
  });
  return after as T;
}

export async function archiveRow<T>(ctx: Ctx, type: EntityTable, id: string, summary: string): Promise<T> {
  return updateRow<T>(ctx, type, id, { archivedAt: ctx.now() }, summary, "archive");
}

/** Owner only, UI only. Removes the row for good; the audit entry keeps a copy. */
export async function hardDelete(ctx: Ctx, type: EntityTable, id: string) {
  await ctx.requireOwner();
  if (ctx.actor.source !== "ui") throw forbidden("Hard delete is only available in the app");
  const before = await requireRow<Record<string, unknown>>(ctx, type, id);
  const t = tableOf(type);
  await ctx.db.delete(t).where(eq(t.id, id));
  await ctx.audit({
    entityType: type,
    entityId: id,
    action: "delete",
    summary: `Deleted ${type} '${String(before.title ?? before.name ?? id)}' for good`,
    before,
    after: null,
  });
}

/** Resolve a member reference (id, email or first name) to a member id. */
export async function resolveMemberId(ctx: Ctx, ref: string | null | undefined): Promise<string | null | undefined> {
  if (ref === undefined) return undefined;
  if (ref === null || ref === "") return null;
  const members = await ctx.members();
  const r = ref.trim().toLowerCase().replace(/^@/, "");
  const hit =
    members.find((m) => m.id.toLowerCase() === r) ??
    members.find((m) => m.email.toLowerCase() === r) ??
    members.find((m) => m.name.toLowerCase() === r) ??
    members.find((m) => m.name.toLowerCase().split(/\s+/)[0] === r) ??
    members.find((m) => m.name.toLowerCase().startsWith(r));
  if (!hit) throw badInput(`No member matches '${ref}'. Members: ${members.map((m) => m.name).join(", ")}`);
  return hit.id;
}

export async function memberName(ctx: Ctx, id: string | null | undefined) {
  if (!id) return null;
  return (await ctx.members()).find((m) => m.id === id)?.name ?? null;
}

export async function notify(
  ctx: Ctx,
  memberId: string | null | undefined,
  n: { type: NotificationType; entityType: string; entityId: string; title: string; body?: string | null; dedupeKey?: string },
): Promise<boolean> {
  if (!memberId) return false;
  const member = (await ctx.members()).find((m) => m.id === memberId);
  if (!member) return false;
  if (member.prefs?.muted?.includes(n.type)) return false;
  const now = ctx.now();
  const res = await ctx.db
    .insert(schema.notifications)
    .values({
      id: newId(),
      createdAt: now,
      updatedAt: now,
      createdBy: ctx.actor.memberId,
      archivedAt: null,
      memberId,
      type: n.type,
      entityType: n.entityType,
      entityId: n.entityId,
      title: n.title,
      body: n.body ?? null,
      readAt: null,
      dedupeKey: n.dedupeKey ?? null,
    })
    .onConflictDoNothing()
    .returning({ id: schema.notifications.id });
  if (!res.length) return false;
  ctx.notified.set(memberId, n.title);
  return true;
}

/** Check optional links point at rows that exist. */
export async function checkLinks(ctx: Ctx, links: { companyId?: string | null; dealId?: string | null; projectId?: string | null }) {
  if (links.companyId) await requireActive(ctx, "company", links.companyId, "Company");
  if (links.dealId) await requireActive(ctx, "deal", links.dealId, "Deal");
  if (links.projectId) await requireActive(ctx, "project", links.projectId, "Project");
}

export function active<T extends { archivedAt: any }>(t: T) {
  return isNull(t.archivedAt);
}

export { and, eq };
