import { and, desc, eq, isNull, type SQL } from "drizzle-orm";
import { attachments } from "../db/schema";
import type { Attachment } from "@shared/types";
import { archiveRow, badInput, insertRow, newId, requireActive, type Ctx } from "./core";

const MAX_BYTES = 25 * 1024 * 1024;
const ATTACHABLE = new Set(["company", "deal", "project"]);

export async function listAttachments(ctx: Ctx, f: { entityType?: string; entityId?: string } = {}): Promise<Attachment[]> {
  const where: SQL[] = [isNull(attachments.archivedAt)];
  if (f.entityType) where.push(eq(attachments.entityType, f.entityType));
  if (f.entityId) where.push(eq(attachments.entityId, f.entityId));
  return (await ctx.db.select().from(attachments).where(and(...where)).orderBy(desc(attachments.createdAt)).limit(200)) as Attachment[];
}

/** R2 can be missing until it is switched on in the Cloudflare account (see wrangler.jsonc). */
const NO_STORAGE = "File storage is not switched on yet. The owner can enable R2 in Cloudflare.";

export async function uploadAttachment(ctx: Ctx, entityType: string, entityId: string, file: File): Promise<Attachment> {
  if (!ATTACHABLE.has(entityType)) throw badInput("Files can be attached to a company, deal or project");
  if (!ctx.env.FILES) throw badInput(NO_STORAGE);
  await requireActive(ctx, entityType as "company", entityId);
  if (file.size > MAX_BYTES) throw badInput("Files can be at most 25 MB");
  const safeName = file.name.replace(/[^\w.\- ]+/g, "_").slice(0, 160) || "file";
  const key = `attachments/${entityType}/${entityId}/${newId()}-${safeName}`;
  await ctx.env.FILES.put(key, file.stream(), { httpMetadata: { contentType: file.type || "application/octet-stream" } });
  return insertRow<Attachment>(
    ctx,
    "attachment",
    { r2Key: key, fileName: file.name, contentType: file.type || null, size: file.size, entityType, entityId },
    `Attached '${file.name}'`,
  );
}

export async function getAttachmentObject(ctx: Ctx, id: string) {
  const a = await requireActive<Attachment>(ctx, "attachment", id, "File");
  if (!ctx.env.FILES) throw badInput(NO_STORAGE);
  const obj = await ctx.env.FILES.get(a.r2Key);
  if (!obj) throw badInput("The file is missing in storage");
  return { attachment: a, object: obj };
}

const TEXT_TYPES = /^(text\/|application\/(json|xml|csv|x-yaml|yaml|markdown))/;
const TEXT_EXT = /\.(txt|md|markdown|csv|json|xml|html?|ya?ml)$/i;

/** Text of a file for Claude. Plain text is read as is; PDF and Office files go through Workers AI. */
export async function getAttachmentText(ctx: Ctx, id: string, maxChars = 100_000) {
  const { attachment, object } = await getAttachmentObject(ctx, id);
  let text: string;
  if (TEXT_TYPES.test(attachment.contentType ?? "") || TEXT_EXT.test(attachment.fileName)) {
    text = await object.text();
  } else if (ctx.env.AI) {
    const blob = new Blob([await object.arrayBuffer()], { type: attachment.contentType ?? "application/octet-stream" });
    const [result] = await ctx.env.AI.toMarkdown([{ name: attachment.fileName, blob }]);
    if (!result || result.format === "error") throw badInput(`No text could be extracted from '${attachment.fileName}'`);
    text = result.data;
  } else {
    throw badInput("Text extraction for this file type needs the Workers AI binding");
  }
  return {
    id: attachment.id,
    fileName: attachment.fileName,
    truncated: text.length > maxChars,
    text: text.slice(0, maxChars),
  };
}

export async function archiveAttachment(ctx: Ctx, id: string) {
  const a = await requireActive<Attachment>(ctx, "attachment", id, "File");
  return archiveRow<Attachment>(ctx, "attachment", id, `Removed file '${a.fileName}'`);
}
