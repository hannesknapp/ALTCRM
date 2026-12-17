import { and, asc, eq, gte, isNull, lte, sql, type SQL } from "drizzle-orm";
import { contentPosts } from "../db/schema";
import type { ContentPost, ContentStatus, Platform } from "@shared/types";
import type { ContentCreate, ContentUpdate } from "@shared/schemas";
import { archiveRow, insertRow, requireActive, resolveMemberId, updateRow, type Ctx } from "./core";

export interface ContentFilter {
  from?: string;
  to?: string;
  status?: ContentStatus;
  platform?: Platform;
  ownerId?: string;
}

export async function listContent(ctx: Ctx, f: ContentFilter = {}): Promise<ContentPost[]> {
  const where: SQL[] = [isNull(contentPosts.archivedAt)];
  if (f.from) where.push(gte(contentPosts.publishAt, f.from));
  if (f.to) where.push(lte(contentPosts.publishAt, `${f.to}T99`));
  if (f.status) where.push(eq(contentPosts.status, f.status));
  if (f.platform) where.push(eq(contentPosts.platform, f.platform));
  if (f.ownerId) {
    const ownerId = await resolveMemberId(ctx, f.ownerId);
    if (ownerId) where.push(eq(contentPosts.ownerId, ownerId));
  }
  return (await ctx.db
    .select()
    .from(contentPosts)
    .where(and(...where))
    .orderBy(sql`${contentPosts.publishAt} IS NULL`, asc(contentPosts.publishAt))) as ContentPost[];
}

export async function createContentPost(ctx: Ctx, input: ContentCreate): Promise<ContentPost> {
  const ownerId = input.ownerId === undefined ? ctx.actor.memberId : await resolveMemberId(ctx, input.ownerId);
  return insertRow<ContentPost>(
    ctx,
    "content_post",
    {
      title: input.title,
      platform: input.platform ?? "LinkedIn",
      status: input.status ?? (input.publishAt ? "scheduled" : "idea"),
      ownerId: ownerId ?? null,
      publishAt: input.publishAt ?? null,
      copy: input.copy ?? null,
      assetLinks: input.assetLinks ?? [],
      postedUrl: input.postedUrl ?? null,
    },
    `Added post '${input.title}'`,
  );
}

export async function updateContentPost(ctx: Ctx, id: string, patch: ContentUpdate): Promise<ContentPost> {
  const before = await requireActive<ContentPost>(ctx, "content_post", id, "Post");
  const values: Record<string, unknown> = { ...patch };
  if (patch.ownerId !== undefined) values.ownerId = await resolveMemberId(ctx, patch.ownerId);
  if (patch.postedUrl && !patch.status && before.status !== "posted") values.status = "posted";
  const summary =
    Object.keys(patch).length === 1 && patch.publishAt !== undefined
      ? `Rescheduled '${before.title}' to ${patch.publishAt ?? "no date"}`
      : `Updated post '${before.title}'`;
  return updateRow<ContentPost>(ctx, "content_post", id, values, summary);
}

export async function archiveContentPost(ctx: Ctx, id: string) {
  const before = await requireActive<ContentPost>(ctx, "content_post", id, "Post");
  return archiveRow<ContentPost>(ctx, "content_post", id, `Archived post '${before.title}'`);
}
