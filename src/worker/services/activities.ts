import { and, desc, eq, inArray, isNull, lt, type SQL } from "drizzle-orm";
import { activities, deals } from "../db/schema";
import type { Activity, ActivityType } from "@shared/types";
import type { ActivityCreate } from "@shared/schemas";
import { checkLinks, insertRow, requireActive, type Ctx } from "./core";

export interface ActivityFilter {
  companyId?: string;
  dealId?: string;
  projectId?: string;
  type?: ActivityType;
  before?: string;
  limit?: number;
}

export async function listActivities(ctx: Ctx, f: ActivityFilter = {}): Promise<Activity[]> {
  const where: SQL[] = [isNull(activities.archivedAt)];
  if (f.companyId) where.push(eq(activities.companyId, f.companyId));
  if (f.dealId) where.push(eq(activities.dealId, f.dealId));
  if (f.projectId) where.push(eq(activities.projectId, f.projectId));
  if (f.type) where.push(eq(activities.type, f.type));
  if (f.before) where.push(lt(activities.occurredAt, f.before));
  const rows = await ctx.db
    .select()
    .from(activities)
    .where(and(...where))
    .orderBy(desc(activities.occurredAt))
    .limit(Math.min(f.limit ?? 50, 500));
  return rows as Activity[];
}

function normalizeOccurredAt(v: string | undefined, now: string) {
  if (!v) return now;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return `${v}T12:00:00.000Z`;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? now : d.toISOString();
}

/**
 * Write one timeline entry. Fills the company from the deal or project, and refreshes
 * `last_activity_at` on the deals it touches so the stale check stays honest.
 */
export async function logActivity(
  ctx: Ctx,
  input: Omit<ActivityCreate, "type"> & { type: ActivityType; meta?: Record<string, unknown> },
  opts: { audit?: boolean } = {},
): Promise<Activity> {
  await checkLinks(ctx, input);
  let companyId = input.companyId ?? null;
  if (!companyId && input.dealId) {
    companyId = (await requireActive<{ companyId: string | null; archivedAt: string | null }>(ctx, "deal", input.dealId, "Deal")).companyId;
  }
  if (!companyId && input.projectId) {
    companyId = (await requireActive<{ companyId: string | null; archivedAt: string | null }>(ctx, "project", input.projectId, "Project")).companyId;
  }
  const now = ctx.now();
  const label = input.type === "note" ? "a note" : input.type === "stage change" ? "a stage change" : input.type === "task done" ? "a finished task" : `a ${input.type}`;
  const activity = await insertRow<Activity>(
    ctx,
    "activity",
    {
      type: input.type,
      body: input.body,
      companyId,
      dealId: input.dealId ?? null,
      projectId: input.projectId ?? null,
      occurredAt: normalizeOccurredAt(input.occurredAt, now),
      meta: input.meta ?? null,
    },
    `Logged ${label}${input.body ? `: ${input.body.slice(0, 80)}` : ""}`,
    { audit: opts.audit },
  );
  // Derived field, not audited: any activity on a deal or its company counts as a touch.
  if (input.dealId) {
    await ctx.db.update(deals).set({ lastActivityAt: now }).where(eq(deals.id, input.dealId));
  } else if (companyId && input.type !== "task done") {
    await ctx.db
      .update(deals)
      .set({ lastActivityAt: now })
      .where(and(eq(deals.companyId, companyId), isNull(deals.archivedAt), inArray(deals.stage, ["Lead", "Contacted", "Call booked", "Pitch sent", "Negotiation"])));
  }
  ctx.changed.add("deal");
  return activity;
}
