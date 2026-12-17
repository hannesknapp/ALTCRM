import { and, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import { contentPosts, deals, tasks } from "./db/schema";
import { addDays, hourIn } from "@shared/dates";
import { OPEN_DEAL_STAGES, type ContentPost, type Deal, type Task } from "@shared/types";
import { isStale, staleDays } from "@shared/overview";
import { Ctx, notify } from "./services/core";

/** Daily reminders go out from this local hour on. The cron runs hourly; dedupe keys keep it to once a day. */
export const REMINDER_HOUR = 8;

export async function runReminders(env: Env, now = new Date(), opts: { force?: boolean } = {}) {
  const ctx = new Ctx(env, { memberId: null, type: "system", source: "cron" });
  const tz = env.TIMEZONE || "Europe/Berlin";
  if (!opts.force && hourIn(tz, now) < REMINDER_HOUR) return { skipped: "before reminder hour" };
  const today = ctx.today();
  const tomorrow = addDays(today, 1);
  let sent = 0;
  const send = async (memberId: string | null, n: Parameters<typeof notify>[2]) => {
    if (await notify(ctx, memberId, n)) sent++;
  };

  const openTasks = (await ctx.db
    .select()
    .from(tasks)
    .where(and(isNull(tasks.archivedAt), ne(tasks.status, "done"), sql`${tasks.dueDate} IS NOT NULL`, sql`${tasks.dueDate} <= ${tomorrow}`))) as Task[];
  for (const t of openTasks) {
    if (t.dueDate === tomorrow) {
      await send(t.ownerId, { type: "task_due_tomorrow", entityType: "task", entityId: t.id, title: `Due tomorrow: ${t.title}`, dedupeKey: `task_due_tomorrow:${t.id}:${t.dueDate}` });
    } else if (t.dueDate! < today) {
      await send(t.ownerId, { type: "task_overdue", entityType: "task", entityId: t.id, title: `Overdue: ${t.title}`, body: `Was due ${t.dueDate}`, dedupeKey: `task_overdue:${t.id}:${today}` });
    }
  }

  const openDeals = (await ctx.db
    .select()
    .from(deals)
    .where(and(isNull(deals.archivedAt), inArray(deals.stage, [...OPEN_DEAL_STAGES])))) as Deal[];
  for (const d of openDeals) {
    if (d.nextStepDue && d.nextStepDue <= today) {
      await send(d.ownerId, {
        type: "deal_next_step_due",
        entityType: "deal",
        entityId: d.id,
        title: `Next step due: ${d.nextStep ?? d.title}`,
        body: d.title,
        dedupeKey: `deal_next_step_due:${d.id}:${d.nextStepDue}:${today}`,
      });
    }
    if (isStale(d, today)) {
      const days = staleDays(d, today);
      // Once when it turns stale, then weekly.
      if (days % 7 === 0 || days === 7) {
        await send(d.ownerId, {
          type: "deal_stale",
          entityType: "deal",
          entityId: d.id,
          title: `No activity for ${days} days: ${d.title}`,
          dedupeKey: `deal_stale:${d.id}:${today}`,
        });
      }
    }
  }

  const posts = (await ctx.db
    .select()
    .from(contentPosts)
    .where(and(isNull(contentPosts.archivedAt), ne(contentPosts.status, "posted"), sql`substr(${contentPosts.publishAt}, 1, 10) IN (${today}, ${tomorrow})`))) as ContentPost[];
  for (const p of posts) {
    const day = p.publishAt!.slice(0, 10);
    if (day === tomorrow) {
      await send(p.ownerId, { type: "content_due_tomorrow", entityType: "content_post", entityId: p.id, title: `Goes out tomorrow: ${p.title}`, body: p.platform, dedupeKey: `content_due_tomorrow:${p.id}:${day}` });
    } else {
      await send(p.ownerId, { type: "content_due_today", entityType: "content_post", entityId: p.id, title: `Goes out today: ${p.title}`, body: `${p.platform} | not posted yet`, dedupeKey: `content_due_today:${p.id}:${day}` });
    }
  }

  await ctx.flush();
  return { sent, today };
}

/** Removes notifications older than 60 days so the table stays small. */
export async function pruneNotifications(env: Env) {
  const ctx = new Ctx(env, { memberId: null, type: "system", source: "cron" });
  const cutoff = new Date(Date.now() - 60 * 86400000).toISOString();
  const { notifications } = await import("./db/schema");
  await ctx.db.delete(notifications).where(and(lt(notifications.createdAt, cutoff), sql`${notifications.readAt} IS NOT NULL`));
}
