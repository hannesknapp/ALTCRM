/* eslint-disable @typescript-eslint/no-explicit-any */
import { and, desc, eq, gte, inArray, isNull, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { auditLog, tables, type EntityTable } from "../db/schema";
import type { AuditEntry } from "@shared/types";
import { badInput, forbidden, getRow, notFound, updateRow, type Ctx } from "./core";

export interface AuditFilter {
  actorType?: "human" | "claude" | "system";
  memberId?: string;
  toolName?: string;
  writesOnly?: boolean;
  before?: string;
  limit?: number;
}

export interface AuditItem extends AuditEntry {
  children: Pick<AuditEntry, "id" | "action" | "entityType" | "entityId" | "summary">[];
}

/** Root audit entries (one per action), newest first, with their side effects attached. */
export async function listAudit(ctx: Ctx, f: AuditFilter = {}): Promise<AuditItem[]> {
  const where: SQL[] = [isNull(auditLog.parentId)];
  if (f.actorType) where.push(eq(auditLog.actorType, f.actorType));
  if (f.memberId) where.push(eq(auditLog.actorMemberId, f.memberId));
  if (f.toolName) where.push(eq(auditLog.toolName, f.toolName));
  if (f.writesOnly) where.push(ne(auditLog.action, "read"));
  if (f.before) where.push(lt(auditLog.createdAt, f.before));
  const roots = (await ctx.db
    .select()
    .from(auditLog)
    .where(and(...where))
    .orderBy(desc(auditLog.createdAt))
    .limit(Math.min(f.limit ?? 50, 200))) as AuditEntry[];
  if (!roots.length) return [];
  const children = await ctx.db
    .select({
      id: auditLog.id,
      parentId: auditLog.parentId,
      action: auditLog.action,
      entityType: auditLog.entityType,
      entityId: auditLog.entityId,
      summary: auditLog.summary,
    })
    .from(auditLog)
    .where(inArray(auditLog.parentId, roots.map((r) => r.id)));
  return roots.map((r) => ({ ...r, children: children.filter((c) => c.parentId === r.id) }));
}

export async function auditStats(ctx: Ctx, days = 14) {
  const since = new Date(Date.now() - days * 86400000).toISOString();
  const base = and(eq(auditLog.actorType, "claude"), isNull(auditLog.parentId), gte(auditLog.createdAt, since));
  const [perDay, perMember, perTool, writes] = await Promise.all([
    ctx.db
      .select({ day: sql<string>`substr(${auditLog.createdAt}, 1, 10)`, n: sql<number>`count(*)` })
      .from(auditLog)
      .where(base)
      .groupBy(sql`substr(${auditLog.createdAt}, 1, 10)`),
    ctx.db.select({ memberId: auditLog.actorMemberId, n: sql<number>`count(*)` }).from(auditLog).where(base).groupBy(auditLog.actorMemberId),
    ctx.db
      .select({ tool: auditLog.toolName, n: sql<number>`count(*)` })
      .from(auditLog)
      .where(base)
      .groupBy(auditLog.toolName)
      .orderBy(desc(sql`count(*)`))
      .limit(8),
    ctx.db
      .select({ n: sql<number>`count(*)` })
      .from(auditLog)
      .where(and(base, ne(auditLog.action, "read"))),
  ]);
  return {
    days,
    perDay: perDay.map((d) => ({ day: d.day, count: Number(d.n) })),
    perMember: perMember.map((m) => ({ memberId: m.memberId, count: Number(m.n) })),
    perTool: perTool.map((t) => ({ tool: t.tool ?? "unknown", count: Number(t.n) })),
    writes: Number(writes[0]?.n ?? 0),
    total: perDay.reduce((s, d) => s + Number(d.n), 0),
  };
}

const IGNORED_KEYS = new Set(["updatedAt", "createdAt", "id", "createdBy"]);

function same(a: unknown, b: unknown) {
  if (a === b) return true;
  if (a == null && b == null) return true;
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Keys an audit entry changed, with old and new values. */
export function changedFields(before: Record<string, unknown> | null, after: Record<string, unknown> | null) {
  if (!before || !after) return [];
  return Object.keys(after)
    .filter((k) => !IGNORED_KEYS.has(k) && !same(before[k], after[k]))
    .map((k) => ({ field: k, from: before[k] ?? null, to: after[k] ?? null }));
}

/**
 * Revert one action and its side effects. Created rows are archived; changed fields go back
 * to their old values, but only where nobody changed them again since. Logged as 'undo'.
 */
export async function undoAction(ctx: Ctx, auditId: string, opts: { onlyClaude?: boolean } = {}) {
  let root = (await ctx.db.select().from(auditLog).where(eq(auditLog.id, auditId)).limit(1))[0] as AuditEntry | undefined;
  if (!root) throw notFound("Action");
  if (root.parentId) {
    root = (await ctx.db.select().from(auditLog).where(eq(auditLog.id, root.parentId)).limit(1))[0] as AuditEntry | undefined;
    if (!root) throw notFound("Action");
  }
  if (root.undoneAt) throw badInput("This action was already undone");
  if (["read", "undo", "delete"].includes(root.action)) throw badInput("This action cannot be undone");
  if (opts.onlyClaude && root.actorType !== "claude") throw forbidden("Claude can only undo actions Claude made");

  const children = (await ctx.db
    .select()
    .from(auditLog)
    .where(eq(auditLog.parentId, root.id))
    .orderBy(desc(auditLog.createdAt))) as AuditEntry[];

  const restored: string[] = [];
  const conflicts: string[] = [];
  for (const e of [...children, root]) {
    if (e.action === "read" || !(e.entityType in tables)) continue;
    const type = e.entityType as EntityTable;
    const current = await getRow<Record<string, any>>(ctx, type, e.entityId);
    if (!current) {
      conflicts.push(`${type} ${e.entityId} no longer exists`);
      continue;
    }
    const label = String(current.title ?? current.name ?? current.body ?? type).slice(0, 60);
    if (e.action === "create") {
      if (!current.archivedAt) {
        await updateRow(ctx, type, e.entityId, { archivedAt: ctx.now() }, `Undo: removed ${type.replace("_", " ")} '${label}'`, "undo");
        restored.push(e.summary ?? e.id);
      }
      continue;
    }
    const patch: Record<string, unknown> = {};
    for (const { field, from, to } of changedFields(e.before, e.after)) {
      if (same(current[field], to)) patch[field] = from;
      else conflicts.push(`${label}: '${field}' was changed again since`);
    }
    if (Object.keys(patch).length) {
      await updateRow(ctx, type, e.entityId, patch, `Undo: ${e.summary ?? e.action}`, "undo");
      restored.push(e.summary ?? e.id);
    }
  }
  if (!restored.length && conflicts.length) throw badInput(`Nothing to undo: ${conflicts.join("; ")}`);
  await ctx.db
    .update(auditLog)
    .set({ undoneAt: ctx.now(), undoneBy: ctx.actor.memberId })
    .where(or(eq(auditLog.id, root.id), eq(auditLog.parentId, root.id)));
  ctx.changed.add("task");
  return { undone: root.summary, restored, conflicts };
}

export async function getAuditForEntity(ctx: Ctx, entityType: string, entityId: string, limit = 30) {
  return (await ctx.db
    .select()
    .from(auditLog)
    .where(and(eq(auditLog.entityType, entityType), eq(auditLog.entityId, entityId), ne(auditLog.action, "read")))
    .orderBy(desc(auditLog.createdAt))
    .limit(limit)) as AuditEntry[];
}
