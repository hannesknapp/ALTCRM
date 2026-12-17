import { and, desc, eq, isNull, sql, type SQL } from "drizzle-orm";
import { projects, tasks } from "../db/schema";
import type { Company, Deal, Project, ProjectStatus } from "@shared/types";
import type { ProjectCreate, ProjectUpdate } from "@shared/schemas";
import { archiveRow, checkLinks, getRow, insertRow, requireActive, updateRow, type Ctx } from "./core";
import { listActivities } from "./activities";
import { listTasks } from "./tasks";

export interface ProjectRow extends Project {
  tasksDone: number;
  tasksTotal: number;
}

export async function listProjects(ctx: Ctx, f: { status?: ProjectStatus; companyId?: string } = {}): Promise<ProjectRow[]> {
  const where: SQL[] = [isNull(projects.archivedAt)];
  if (f.status) where.push(eq(projects.status, f.status));
  if (f.companyId) where.push(eq(projects.companyId, f.companyId));
  const [rows, agg] = await Promise.all([
    ctx.db.select().from(projects).where(and(...where)).orderBy(sql`${projects.deadline} IS NULL`, projects.deadline, desc(projects.updatedAt)),
    ctx.db
      .select({
        projectId: tasks.projectId,
        total: sql<number>`count(*)`,
        done: sql<number>`sum(case when ${tasks.status} = 'done' then 1 else 0 end)`,
      })
      .from(tasks)
      .where(isNull(tasks.archivedAt))
      .groupBy(tasks.projectId),
  ]);
  const map = new Map(agg.map((a) => [a.projectId, a]));
  return (rows as Project[]).map((p) => ({
    ...p,
    tasksTotal: Number(map.get(p.id)?.total ?? 0),
    tasksDone: Number(map.get(p.id)?.done ?? 0),
  }));
}

export async function getProject(ctx: Ctx, id: string) {
  const project = await requireActive<Project>(ctx, "project", id, "Project");
  const [company, deal, projectTasks, timeline] = await Promise.all([
    project.companyId ? getRow<Company>(ctx, "company", project.companyId) : null,
    project.dealId ? getRow<Deal>(ctx, "deal", project.dealId) : null,
    listTasks(ctx, { projectId: id, doneDays: 3650 }),
    listActivities(ctx, { projectId: id, limit: 50 }),
  ]);
  return { ...project, company, deal, tasks: projectTasks, activities: timeline };
}

export async function createProject(ctx: Ctx, input: ProjectCreate): Promise<Project> {
  await checkLinks(ctx, { companyId: input.companyId, dealId: input.dealId });
  let companyId = input.companyId ?? null;
  if (!companyId && input.dealId) companyId = (await requireActive<Deal>(ctx, "deal", input.dealId, "Deal")).companyId;
  return insertRow<Project>(
    ctx,
    "project",
    {
      name: input.name,
      companyId,
      dealId: input.dealId ?? null,
      status: input.status ?? "planned",
      startDate: input.startDate ?? null,
      deadline: input.deadline ?? null,
      notes: input.notes ?? null,
    },
    `Created project '${input.name}'`,
  );
}

export async function updateProject(ctx: Ctx, id: string, patch: ProjectUpdate): Promise<Project> {
  const before = await requireActive<Project>(ctx, "project", id, "Project");
  await checkLinks(ctx, { companyId: patch.companyId, dealId: patch.dealId });
  return updateRow<Project>(ctx, "project", id, patch, `Updated project '${before.name}'`);
}

export async function archiveProject(ctx: Ctx, id: string) {
  const before = await requireActive<Project>(ctx, "project", id, "Project");
  return archiveRow<Project>(ctx, "project", id, `Archived project '${before.name}'`);
}
