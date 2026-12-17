import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { members, notifications } from "../db/schema";
import { MEMBER_COLORS, type Member, type Notification } from "@shared/types";
import { badInput, forbidden, insertRow, newId, requireRow, updateRow, type Ctx } from "./core";

export async function listMembers(ctx: Ctx, includeRemoved = false): Promise<Member[]> {
  const rows = await ctx.db
    .select()
    .from(members)
    .where(includeRemoved ? undefined : isNull(members.archivedAt))
    .orderBy(members.createdAt);
  return rows as Member[];
}

async function nextColor(ctx: Ctx) {
  const used = new Set((await listMembers(ctx, true)).map((m) => m.color));
  return MEMBER_COLORS.find((c) => !used.has(c)) ?? MEMBER_COLORS[used.size % MEMBER_COLORS.length];
}

export async function inviteMember(ctx: Ctx, input: { name: string; email: string; role?: "owner" | "member" }) {
  await ctx.requireOwner();
  const email = input.email.toLowerCase();
  const existing = (await ctx.db.select().from(members).where(eq(members.email, email)).limit(1))[0] as Member | undefined;
  let member: Member;
  if (existing && !existing.archivedAt) throw badInput(`${email} is already a member`);
  if (existing) {
    member = await updateRow<Member>(ctx, "member", existing.id, { archivedAt: null, name: input.name, role: input.role ?? "member" }, `Re-invited ${input.name}`);
  } else {
    member = await insertRow<Member>(
      ctx,
      "member",
      { name: input.name, email, role: input.role ?? "member", color: await nextColor(ctx), avatarUrl: null, prefs: {} },
      `Invited ${input.name} (${email})`,
    );
  }
  const access = await syncAccessPolicy(ctx);
  return { member, access };
}

export async function removeMember(ctx: Ctx, id: string) {
  await ctx.requireOwner();
  if (id === ctx.actor.memberId) throw forbidden("You cannot remove yourself");
  const m = await requireRow<Member>(ctx, "member", id, "Member");
  const member = await updateRow<Member>(ctx, "member", id, { archivedAt: ctx.now() }, `Removed ${m.name}`, "archive");
  const access = await syncAccessPolicy(ctx);
  return { member, access };
}

export async function updateProfile(ctx: Ctx, patch: { name?: string; color?: string; avatarUrl?: string | null; prefs?: Member["prefs"] }) {
  if (!ctx.actor.memberId) throw forbidden();
  const me = await requireRow<Member>(ctx, "member", ctx.actor.memberId, "Member");
  const values: Record<string, unknown> = { ...patch };
  if (patch.prefs) values.prefs = { ...me.prefs, ...patch.prefs };
  return updateRow<Member>(ctx, "member", me.id, values, `Updated profile of ${me.name}`);
}

/** First login of the owner on an empty install creates the owner row. */
export async function bootstrapOwner(env: Env, db: Ctx["db"], email: string): Promise<Member | null> {
  if (!env.OWNER_EMAIL || env.OWNER_EMAIL.toLowerCase() !== email.toLowerCase()) return null;
  const count = await db.select({ n: sql<number>`count(*)` }).from(members);
  if (Number(count[0]?.n ?? 0) > 0) return null;
  const now = new Date().toISOString();
  const row = {
    id: newId(),
    createdAt: now,
    updatedAt: now,
    createdBy: null,
    archivedAt: null,
    name: email.split("@")[0].replace(/^\w/, (c) => c.toUpperCase()),
    email: email.toLowerCase(),
    avatarUrl: null,
    role: "owner" as const,
    color: MEMBER_COLORS[0],
    prefs: {},
  };
  await db.insert(members).values(row);
  return row;
}

/**
 * Keep the Cloudflare Access policy in step with the members table: the table is the source of
 * truth, the policy's include list is rebuilt from it. Skipped (and reported) when not configured.
 */
/** Whether invites and removals are mirrored into a Cloudflare Access policy (optional, see docs/decisions.md). */
export const accessSyncConfigured = (env: Env) => Boolean(env.CF_API_TOKEN && env.CF_ACCOUNT_ID && env.ACCESS_POLICY_ID);

export async function syncAccessPolicy(ctx: Ctx): Promise<{ synced: boolean; configured?: false; reason?: string }> {
  const { CF_API_TOKEN, CF_ACCOUNT_ID, ACCESS_POLICY_ID } = ctx.env;
  if (!accessSyncConfigured(ctx.env)) {
    return { synced: false, configured: false, reason: "Access sync is not configured (CF_API_TOKEN, ACCESS_POLICY_ID)" };
  }
  const emails = (await listMembers(ctx)).map((m) => m.email);
  const url = `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/access/policies/${ACCESS_POLICY_ID}`;
  const headers = { Authorization: `Bearer ${CF_API_TOKEN}`, "Content-Type": "application/json" };
  const current = await fetch(url, { headers });
  if (!current.ok) return { synced: false, reason: `Could not read the Access policy (${current.status})` };
  const policy = ((await current.json()) as { result: Record<string, unknown> }).result;
  const res = await fetch(url, {
    method: "PUT",
    headers,
    body: JSON.stringify({
      name: policy.name,
      decision: policy.decision ?? "allow",
      include: emails.map((email) => ({ email: { email } })),
      exclude: policy.exclude ?? [],
      require: policy.require ?? [],
      session_duration: policy.session_duration,
    }),
  });
  if (!res.ok) return { synced: false, reason: `Could not update the Access policy (${res.status})` };
  return { synced: true };
}

export async function listNotifications(ctx: Ctx, limit = 50): Promise<{ items: Notification[]; unread: number }> {
  if (!ctx.actor.memberId) return { items: [], unread: 0 };
  const [items, unread] = await Promise.all([
    ctx.db
      .select()
      .from(notifications)
      .where(and(eq(notifications.memberId, ctx.actor.memberId), isNull(notifications.archivedAt)))
      .orderBy(desc(notifications.createdAt))
      .limit(limit),
    ctx.db
      .select({ n: sql<number>`count(*)` })
      .from(notifications)
      .where(and(eq(notifications.memberId, ctx.actor.memberId), isNull(notifications.readAt), isNull(notifications.archivedAt))),
  ]);
  return { items: items as Notification[], unread: Number(unread[0]?.n ?? 0) };
}

export async function markNotificationsRead(ctx: Ctx, id?: string) {
  if (!ctx.actor.memberId) return;
  const where = id
    ? and(eq(notifications.id, id), eq(notifications.memberId, ctx.actor.memberId))
    : and(eq(notifications.memberId, ctx.actor.memberId), isNull(notifications.readAt));
  await ctx.db.update(notifications).set({ readAt: ctx.now() }).where(where);
}
