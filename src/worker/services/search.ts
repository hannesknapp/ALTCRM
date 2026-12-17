import { and, desc, isNull, like, or } from "drizzle-orm";
import { activities, companies, contacts, contentPosts, deals, projects, tasks } from "../db/schema";
import { appPath } from "@shared/types";
import type { Ctx } from "./core";

export interface SearchHit {
  type: "company" | "contact" | "deal" | "project" | "task" | "content_post" | "activity";
  id: string;
  title: string;
  subtitle: string | null;
  url: string;
}

/** Plain substring search across everything. Small data, so LIKE is fast enough and predictable. */
export async function search(ctx: Ctx, q: string, perType = 6): Promise<SearchHit[]> {
  const term = q.trim();
  if (!term) return [];
  const p = `%${term.replace(/[%_]/g, (m) => `\\${m}`)}%`;
  const [cos, cons, ds, ps, ts, posts, acts] = await Promise.all([
    ctx.db
      .select()
      .from(companies)
      .where(and(isNull(companies.archivedAt), or(like(companies.name, p), like(companies.website, p), like(companies.industry, p), like(companies.notes, p))))
      .limit(perType),
    ctx.db
      .select()
      .from(contacts)
      .where(and(isNull(contacts.archivedAt), or(like(contacts.name, p), like(contacts.email, p), like(contacts.role, p))))
      .limit(perType),
    ctx.db
      .select()
      .from(deals)
      .where(and(isNull(deals.archivedAt), or(like(deals.title, p), like(deals.offer, p), like(deals.nextStep, p))))
      .limit(perType),
    ctx.db
      .select()
      .from(projects)
      .where(and(isNull(projects.archivedAt), or(like(projects.name, p), like(projects.notes, p))))
      .limit(perType),
    ctx.db
      .select()
      .from(tasks)
      .where(and(isNull(tasks.archivedAt), or(like(tasks.title, p), like(tasks.notes, p))))
      .orderBy(desc(tasks.updatedAt))
      .limit(perType),
    ctx.db
      .select()
      .from(contentPosts)
      .where(and(isNull(contentPosts.archivedAt), or(like(contentPosts.title, p), like(contentPosts.copy, p))))
      .limit(perType),
    ctx.db
      .select()
      .from(activities)
      .where(and(isNull(activities.archivedAt), like(activities.body, p)))
      .orderBy(desc(activities.occurredAt))
      .limit(perType),
  ]);
  const names = new Map(
    (await ctx.db.select({ id: companies.id, name: companies.name }).from(companies)).map((c) => [c.id, c.name]),
  );
  const co = (id: string | null) => (id ? (names.get(id) ?? null) : null);
  return [
    ...cos.map((c) => ({ type: "company" as const, id: c.id, title: c.name, subtitle: c.status, url: appPath("company", c.id) })),
    ...ds.map((d) => ({ type: "deal" as const, id: d.id, title: d.title, subtitle: [co(d.companyId), d.stage].filter(Boolean).join(" | "), url: appPath("deal", d.id) })),
    ...ts.map((t) => ({ type: "task" as const, id: t.id, title: t.title, subtitle: [t.status, t.dueDate, co(t.companyId)].filter(Boolean).join(" | "), url: appPath("task", t.id) })),
    ...ps.map((x) => ({ type: "project" as const, id: x.id, title: x.name, subtitle: [co(x.companyId), x.status].filter(Boolean).join(" | "), url: appPath("project", x.id) })),
    ...cons.map((c) => ({ type: "contact" as const, id: c.id, title: c.name, subtitle: [c.role, co(c.companyId)].filter(Boolean).join(" | "), url: appPath("contact", c.id, { companyId: c.companyId }) })),
    ...posts.map((x) => ({ type: "content_post" as const, id: x.id, title: x.title, subtitle: [x.platform, x.status, x.publishAt?.slice(0, 10)].filter(Boolean).join(" | "), url: appPath("content_post", x.id) })),
    ...acts.map((a) => ({ type: "activity" as const, id: a.id, title: a.body.slice(0, 90), subtitle: [a.type, co(a.companyId), a.occurredAt.slice(0, 10)].filter(Boolean).join(" | "), url: appPath("activity", a.id, { companyId: a.companyId }) })),
  ];
}
