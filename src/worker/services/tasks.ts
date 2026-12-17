import { and, desc, eq, gte, isNull, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { tasks } from "../db/schema";
import type { Task, TaskStatus } from "@shared/types";
import type { TaskCreate, TaskUpdate } from "@shared/schemas";
import { nextOccurrence } from "@shared/dates";
import {
  archiveRow,
  badInput,
  checkLinks,
  insertRow,
  memberName,
  notify,
  requireActive,
  resolveMemberId,
  updateRow,
  type Ctx,
} from "./core";
import { logActivity } from "./activities";

export interface TaskFilter {
  ownerId?: string | null;
  status?: TaskStatus | "open";
  dueFrom?: string;
  dueTo?: string;
  companyId?: string;
  dealId?: string;
  projectId?: string;
  /** Days of finished tasks to include when no status is given. Default 30. */
  doneDays?: number;
  limit?: number;
}

export async function listTasks(ctx: Ctx, f: TaskFilter = {}): Promise<Task[]> {
  const where: SQL[] = [isNull(tasks.archivedAt)];
  if (f.ownerId !== undefined) {
    const ownerId = await resolveMemberId(ctx, f.ownerId);
    where.push(ownerId ? eq(tasks.ownerId, ownerId) : isNull(tasks.ownerId));
  }
  if (f.status === "open") where.push(ne(tasks.status, "done"));
  else if (f.status) where.push(eq(tasks.status, f.status));
  else {
    const since = new Date(Date.now() - (f.doneDays ?? 30) * 86400000).toISOString();
    where.push(or(ne(tasks.status, "done"), gte(tasks.completedAt, since))!);
  }
  if (f.dueFrom) where.push(gte(tasks.dueDate, f.dueFrom));
  if (f.dueTo) where.push(lte(tasks.dueDate, f.dueTo));
  if (f.companyId) where.push(eq(tasks.companyId, f.companyId));
  if (f.dealId) where.push(eq(tasks.dealId, f.dealId));
  if (f.projectId) where.push(eq(tasks.projectId, f.projectId));
  const rows = await ctx.db
    .select()
    .from(tasks)
    .where(and(...where))
    .orderBy(sql`${tasks.dueDate} IS NULL`, tasks.dueDate, desc(tasks.priority), tasks.createdAt)
    .limit(Math.min(f.limit ?? 2000, 5000));
  return rows as Task[];
}

export async function getTask(ctx: Ctx, id: string) {
  return requireActive<Task>(ctx, "task", id, "Task");
}

export async function createTask(ctx: Ctx, input: TaskCreate): Promise<Task> {
  const ownerId = input.ownerId === undefined ? ctx.actor.memberId : await resolveMemberId(ctx, input.ownerId);
  await checkLinks(ctx, input);
  const links = await inheritLinks(ctx, input);
  const status = input.status ?? "todo";
  const task = await insertRow<Task>(
    ctx,
    "task",
    {
      title: input.title,
      notes: input.notes ?? null,
      status,
      ownerId: ownerId ?? null,
      dueDate: input.dueDate ?? null,
      priority: input.priority ?? "normal",
      companyId: links.companyId ?? null,
      dealId: input.dealId ?? null,
      projectId: input.projectId ?? null,
      recurrence: input.recurrence ?? null,
      completedAt: status === "done" ? ctx.now() : null,
      completedBy: status === "done" ? ctx.actor.memberId : null,
    },
    `Created task '${input.title}'${ownerId && ownerId !== ctx.actor.memberId ? ` for ${await memberName(ctx, ownerId)}` : ""}`,
  );
  if (task.ownerId && task.ownerId !== ctx.actor.memberId) {
    await notify(ctx, task.ownerId, {
      type: "task_assigned",
      entityType: "task",
      entityId: task.id,
      title: `${(await ctx.me())?.name.split(" ")[0] ?? "Someone"}${ctx.actor.type === "claude" ? " (via Claude)" : ""} assigned you: ${task.title}`,
    });
  }
  return task;
}

/** A task linked to a deal or project also belongs to that deal's or project's company. */
async function inheritLinks(ctx: Ctx, input: { companyId?: string | null; dealId?: string | null; projectId?: string | null }) {
  let companyId = input.companyId;
  if (!companyId && input.dealId) {
    const deal = await requireActive<{ companyId: string | null; archivedAt: string | null }>(ctx, "deal", input.dealId, "Deal");
    companyId = deal.companyId;
  }
  if (!companyId && input.projectId) {
    const project = await requireActive<{ companyId: string | null; archivedAt: string | null }>(ctx, "project", input.projectId, "Project");
    companyId = project.companyId;
  }
  return { companyId };
}

export async function updateTask(ctx: Ctx, id: string, patch: TaskUpdate): Promise<Task> {
  const before = await getTask(ctx, id);
  if (patch.status === "done" && before.status !== "done") {
    const rest = { ...patch };
    delete rest.status;
    if (Object.keys(rest).length) await updateTask(ctx, id, rest);
    return completeTask(ctx, id);
  }
  const values: Record<string, unknown> = { ...patch };
  if (patch.ownerId !== undefined) values.ownerId = await resolveMemberId(ctx, patch.ownerId);
  await checkLinks(ctx, patch);
  if (patch.dealId || patch.projectId) {
    const { companyId } = await inheritLinks(ctx, { companyId: patch.companyId ?? before.companyId, dealId: patch.dealId, projectId: patch.projectId });
    values.companyId = companyId ?? null;
  }
  if (patch.status && patch.status !== "done" && before.status === "done") {
    values.completedAt = null;
    values.completedBy = null;
  }
  const after = await updateRow<Task>(ctx, "task", id, values, describeTaskChange(before, values));
  if (after.ownerId && after.ownerId !== before.ownerId && after.ownerId !== ctx.actor.memberId) {
    await notify(ctx, after.ownerId, {
      type: "task_assigned",
      entityType: "task",
      entityId: after.id,
      title: `${(await ctx.me())?.name.split(" ")[0] ?? "Someone"}${ctx.actor.type === "claude" ? " (via Claude)" : ""} assigned you: ${after.title}`,
    });
  }
  return after;
}

function describeTaskChange(before: Task, values: Record<string, unknown>) {
  const keys = Object.keys(values).filter((k) => values[k] !== undefined);
  if (keys.length === 1 && keys[0] === "dueDate") return `Moved '${before.title}' to ${values.dueDate ?? "no date"}`;
  if (keys.length === 1 && keys[0] === "status") return `Set '${before.title}' to ${values.status}`;
  return `Updated task '${before.title}'`;
}

export async function completeTask(ctx: Ctx, id: string): Promise<Task & { next?: Task }> {
  const before = await getTask(ctx, id);
  if (before.status === "done") return before;
  const task = await updateRow<Task>(
    ctx,
    "task",
    id,
    { status: "done", completedAt: ctx.now(), completedBy: ctx.actor.memberId },
    `Completed task '${before.title}'`,
    "complete",
  );
  if (task.companyId || task.dealId || task.projectId) {
    await logActivity(
      ctx,
      {
        type: "task done",
        body: task.title,
        companyId: task.companyId,
        dealId: task.dealId,
        projectId: task.projectId,
        meta: { taskId: task.id },
      },
      { audit: true },
    );
  }
  let next: Task | undefined;
  if (task.recurrence) {
    const due = nextOccurrence(task.recurrence, task.dueDate && task.dueDate > ctx.today() ? task.dueDate : ctx.today());
    if (due) {
      next = await createTask(ctx, {
        title: task.title,
        notes: task.notes,
        ownerId: task.ownerId,
        dueDate: due,
        priority: task.priority,
        companyId: task.companyId,
        dealId: task.dealId,
        projectId: task.projectId,
        recurrence: task.recurrence,
      });
    }
  }
  return next ? { ...task, next } : task;
}

export async function reopenTask(ctx: Ctx, id: string): Promise<Task> {
  const before = await getTask(ctx, id);
  if (before.status !== "done") throw badInput("Task is not done");
  return updateRow<Task>(ctx, "task", id, { status: "todo", completedAt: null, completedBy: null }, `Reopened task '${before.title}'`, "reopen");
}

export async function archiveTask(ctx: Ctx, id: string): Promise<Task> {
  const before = await getTask(ctx, id);
  return archiveRow<Task>(ctx, "task", id, `Archived task '${before.title}'`);
}
