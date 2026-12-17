import { and, asc, desc, eq, inArray, isNull, like, or, sql, type SQL } from "drizzle-orm";
import { activities, attachments, companies, contacts, deals, projects, tasks } from "../db/schema";
import type { Attachment, Company, CompanyStatus, Contact, Deal, Project, Task } from "@shared/types";
import { OPEN_DEAL_STAGES } from "@shared/types";
import type { CompanyCreate, CompanyUpdate, ContactCreate, ContactUpdate } from "@shared/schemas";
import { archiveRow, badInput, insertRow, requireActive, updateRow, type Ctx } from "./core";
import { listActivities } from "./activities";

export interface CompanyRow extends Company {
  openDeals: number;
  openDealValue: number;
  openTasks: number;
  lastContactAt: string | null;
}

export async function listCompanies(ctx: Ctx, f: { status?: CompanyStatus; q?: string } = {}): Promise<CompanyRow[]> {
  const where: SQL[] = [isNull(companies.archivedAt)];
  if (f.status) where.push(eq(companies.status, f.status));
  if (f.q) where.push(or(like(companies.name, `%${f.q}%`), like(companies.website, `%${f.q}%`), like(companies.industry, `%${f.q}%`))!);
  const [rows, dealAgg, taskAgg, contactAgg] = await Promise.all([
    ctx.db.select().from(companies).where(and(...where)).orderBy(asc(companies.name)),
    ctx.db
      .select({ companyId: deals.companyId, n: sql<number>`count(*)`, value: sql<number>`coalesce(sum(${deals.valueEur}), 0)` })
      .from(deals)
      .where(and(isNull(deals.archivedAt), inArray(deals.stage, [...OPEN_DEAL_STAGES])))
      .groupBy(deals.companyId),
    ctx.db
      .select({ companyId: tasks.companyId, n: sql<number>`count(*)` })
      .from(tasks)
      .where(and(isNull(tasks.archivedAt), sql`${tasks.status} != 'done'`))
      .groupBy(tasks.companyId),
    ctx.db
      .select({ companyId: activities.companyId, last: sql<string>`max(${activities.occurredAt})` })
      .from(activities)
      .where(and(isNull(activities.archivedAt), inArray(activities.type, ["call", "email", "meeting"])))
      .groupBy(activities.companyId),
  ]);
  const dealMap = new Map(dealAgg.map((d) => [d.companyId, d]));
  const taskMap = new Map(taskAgg.map((t) => [t.companyId, t.n]));
  const contactMap = new Map(contactAgg.map((c) => [c.companyId, c.last]));
  return (rows as Company[]).map((c) => ({
    ...c,
    openDeals: Number(dealMap.get(c.id)?.n ?? 0),
    openDealValue: Number(dealMap.get(c.id)?.value ?? 0),
    openTasks: Number(taskMap.get(c.id) ?? 0),
    lastContactAt: contactMap.get(c.id) ?? null,
  }));
}

export async function getCompany(ctx: Ctx, id: string) {
  const company = await requireActive<Company>(ctx, "company", id, "Company");
  const [contactRows, dealRows, projectRows, taskRows, timeline, files] = await Promise.all([
    ctx.db.select().from(contacts).where(and(eq(contacts.companyId, id), isNull(contacts.archivedAt))).orderBy(asc(contacts.name)),
    ctx.db.select().from(deals).where(and(eq(deals.companyId, id), isNull(deals.archivedAt))).orderBy(desc(deals.updatedAt)),
    ctx.db.select().from(projects).where(and(eq(projects.companyId, id), isNull(projects.archivedAt))).orderBy(desc(projects.updatedAt)),
    ctx.db
      .select()
      .from(tasks)
      .where(and(eq(tasks.companyId, id), isNull(tasks.archivedAt), sql`${tasks.status} != 'done'`))
      .orderBy(sql`${tasks.dueDate} IS NULL`, tasks.dueDate),
    listActivities(ctx, { companyId: id, limit: 20 }),
    ctx.db
      .select()
      .from(attachments)
      .where(and(eq(attachments.entityType, "company"), eq(attachments.entityId, id), isNull(attachments.archivedAt)))
      .orderBy(desc(attachments.createdAt)),
  ]);
  return {
    ...company,
    contacts: contactRows as Contact[],
    deals: dealRows as Deal[],
    projects: projectRows as Project[],
    openTasks: taskRows as Task[],
    activities: timeline,
    attachments: files as Attachment[],
  };
}

async function assertUniqueName(ctx: Ctx, name: string, exceptId?: string) {
  const rows = await ctx.db
    .select({ id: companies.id })
    .from(companies)
    .where(and(isNull(companies.archivedAt), sql`lower(${companies.name}) = lower(${name})`));
  if (rows.some((r) => r.id !== exceptId)) throw badInput(`A company called '${name}' already exists`);
}

export async function createCompany(ctx: Ctx, input: CompanyCreate): Promise<Company> {
  await assertUniqueName(ctx, input.name);
  return insertRow<Company>(
    ctx,
    "company",
    {
      name: input.name,
      website: input.website ?? null,
      industry: input.industry ?? null,
      size: input.size ?? null,
      source: input.source ?? null,
      status: input.status ?? "lead",
      notes: input.notes ?? null,
    },
    `Added company '${input.name}'`,
  );
}

export async function updateCompany(ctx: Ctx, id: string, patch: CompanyUpdate): Promise<Company> {
  const before = await requireActive<Company>(ctx, "company", id, "Company");
  if (patch.name && patch.name !== before.name) await assertUniqueName(ctx, patch.name, id);
  return updateRow<Company>(ctx, "company", id, patch, `Updated company '${before.name}'`);
}

export async function archiveCompany(ctx: Ctx, id: string) {
  const before = await requireActive<Company>(ctx, "company", id, "Company");
  return archiveRow<Company>(ctx, "company", id, `Archived company '${before.name}'`);
}

export async function createContact(ctx: Ctx, input: ContactCreate): Promise<Contact> {
  if (input.companyId) await requireActive(ctx, "company", input.companyId, "Company");
  return insertRow<Contact>(
    ctx,
    "contact",
    {
      companyId: input.companyId ?? null,
      name: input.name,
      role: input.role ?? null,
      email: input.email ?? null,
      phone: input.phone ?? null,
      linkedin: input.linkedin ?? null,
      lastContactedAt: input.lastContactedAt ?? null,
    },
    `Added contact '${input.name}'`,
  );
}

export async function updateContact(ctx: Ctx, id: string, patch: ContactUpdate): Promise<Contact> {
  const before = await requireActive<Contact>(ctx, "contact", id, "Contact");
  if (patch.companyId) await requireActive(ctx, "company", patch.companyId, "Company");
  return updateRow<Contact>(ctx, "contact", id, patch, `Updated contact '${before.name}'`);
}

export async function archiveContact(ctx: Ctx, id: string) {
  const before = await requireActive<Contact>(ctx, "contact", id, "Contact");
  return archiveRow<Contact>(ctx, "contact", id, `Archived contact '${before.name}'`);
}

export async function listContacts(ctx: Ctx, companyId?: string): Promise<Contact[]> {
  const where: SQL[] = [isNull(contacts.archivedAt)];
  if (companyId) where.push(eq(contacts.companyId, companyId));
  return (await ctx.db.select().from(contacts).where(and(...where)).orderBy(asc(contacts.name))) as Contact[];
}
