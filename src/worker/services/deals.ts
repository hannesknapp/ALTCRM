import { and, desc, eq, inArray, isNull, type SQL } from "drizzle-orm";
import { companies, deals } from "../db/schema";
import type { Company, Deal, DealStage } from "@shared/types";
import { OPEN_DEAL_STAGES } from "@shared/types";
import type { DealCreate, DealUpdate } from "@shared/schemas";
import { archiveRow, badInput, checkLinks, getRow, insertRow, requireActive, resolveMemberId, updateRow, type Ctx } from "./core";
import { listActivities, logActivity } from "./activities";
import { listTasks } from "./tasks";

export interface DealFilter {
  stage?: DealStage;
  ownerId?: string;
  companyId?: string;
  /** Include Won and Lost deals. Default true. */
  includeClosed?: boolean;
}

export async function listDeals(ctx: Ctx, f: DealFilter = {}): Promise<Deal[]> {
  const where: SQL[] = [isNull(deals.archivedAt)];
  if (f.stage) where.push(eq(deals.stage, f.stage));
  if (f.ownerId) {
    const ownerId = await resolveMemberId(ctx, f.ownerId);
    if (ownerId) where.push(eq(deals.ownerId, ownerId));
  }
  if (f.companyId) where.push(eq(deals.companyId, f.companyId));
  if (f.includeClosed === false) where.push(inArray(deals.stage, [...OPEN_DEAL_STAGES]));
  return (await ctx.db.select().from(deals).where(and(...where)).orderBy(desc(deals.updatedAt))) as Deal[];
}

export async function getDeal(ctx: Ctx, id: string) {
  const deal = await requireActive<Deal>(ctx, "deal", id, "Deal");
  const [company, timeline, openTasks] = await Promise.all([
    deal.companyId ? getRow<Company>(ctx, "company", deal.companyId) : null,
    listActivities(ctx, { dealId: id, limit: 50 }),
    listTasks(ctx, { dealId: id }),
  ]);
  return { ...deal, company, activities: timeline, tasks: openTasks };
}

export async function createDeal(ctx: Ctx, input: DealCreate): Promise<Deal> {
  await checkLinks(ctx, { companyId: input.companyId });
  const ownerId = input.ownerId === undefined ? ctx.actor.memberId : await resolveMemberId(ctx, input.ownerId);
  const now = ctx.now();
  const stage = input.stage ?? "Lead";
  if (stage === "Lost" && !input.lostReason) throw badInput("Give a short lostReason when a deal is Lost");
  const deal = await insertRow<Deal>(
    ctx,
    "deal",
    {
      companyId: input.companyId ?? null,
      title: input.title,
      stage,
      valueEur: input.valueEur ?? null,
      offer: input.offer ?? null,
      ownerId: ownerId ?? null,
      expectedClose: input.expectedClose ?? null,
      nextStep: input.nextStep ?? null,
      nextStepDue: input.nextStepDue ?? null,
      lostReason: input.lostReason ?? null,
      stageChangedAt: now,
      lastActivityAt: now,
    },
    `Created deal '${input.title}'`,
  );
  if (deal.companyId) {
    const company = await getRow<Company>(ctx, "company", deal.companyId);
    if (company?.status === "not a fit") {
      await updateRow(ctx, "company", company.id, { status: "lead" }, `Set ${company.name} back to lead`);
    }
  }
  return deal;
}

export async function updateDeal(ctx: Ctx, id: string, patch: DealUpdate): Promise<Deal> {
  const before = await requireActive<Deal>(ctx, "deal", id, "Deal");
  const { stage, ...rest } = patch;
  const values: Record<string, unknown> = { ...rest };
  if (patch.ownerId !== undefined) values.ownerId = await resolveMemberId(ctx, patch.ownerId);
  await checkLinks(ctx, { companyId: patch.companyId });
  let deal = before;
  if (Object.values(values).some((v) => v !== undefined)) {
    deal = await updateRow<Deal>(ctx, "deal", id, values, `Updated deal '${before.title}'`);
  }
  if (stage && stage !== before.stage) deal = await moveDealStage(ctx, id, stage, patch.lostReason ?? undefined);
  return deal;
}

export async function moveDealStage(ctx: Ctx, id: string, stage: DealStage, lostReason?: string | null): Promise<Deal> {
  const before = await requireActive<Deal>(ctx, "deal", id, "Deal");
  if (before.stage === stage) return before;
  if (stage === "Lost" && !lostReason?.trim()) throw badInput("Moving a deal to Lost needs a short lostReason");
  const now = ctx.now();
  const deal = await updateRow<Deal>(
    ctx,
    "deal",
    id,
    {
      stage,
      stageChangedAt: now,
      lastActivityAt: now,
      lostReason: stage === "Lost" ? lostReason!.trim() : before.lostReason,
    },
    `Moved deal '${before.title}' from ${before.stage} to ${stage}`,
    "stage change",
  );
  await logActivity(ctx, {
    type: "stage change",
    body: stage === "Lost" ? `${before.stage} → Lost | ${lostReason}` : `${before.stage} → ${stage}`,
    dealId: id,
    companyId: before.companyId,
    meta: { from: before.stage, to: stage },
  });
  if (stage === "Won" && before.companyId) {
    const company = await getRow<Company>(ctx, "company", before.companyId);
    if (company && company.status !== "active client") {
      await updateRow(ctx, "company", company.id, { status: "active client" }, `Marked ${company.name} as active client`);
    }
  }
  return deal;
}

export async function archiveDeal(ctx: Ctx, id: string) {
  const before = await requireActive<Deal>(ctx, "deal", id, "Deal");
  return archiveRow<Deal>(ctx, "deal", id, `Archived deal '${before.title}'`);
}

export async function companyNames(ctx: Ctx): Promise<Map<string, string>> {
  const rows = await ctx.db.select({ id: companies.id, name: companies.name }).from(companies);
  return new Map(rows.map((r) => [r.id, r.name]));
}
