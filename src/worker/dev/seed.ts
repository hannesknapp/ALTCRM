import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../db/schema";
import { MEMBER_COLORS, type Member } from "@shared/types";
import { addDays } from "@shared/dates";
import { Ctx, newId } from "../services/core";
import { createTask, completeTask } from "../services/tasks";
import { createCompany, createContact } from "../services/companies";
import { createDeal, moveDealStage } from "../services/deals";
import { createProject } from "../services/projects";
import { createContentPost } from "../services/content";
import { logActivity } from "../services/activities";
import { runTool } from "../mcp/server";
import { TOOL_BY_NAME } from "../mcp/tools";

export const DEV_MEMBERS = [
  { name: "Hannes Knapp", email: "hannes@play-brief.com", role: "owner" as const },
  { name: "Zaid Aboobacker", email: "zaid@play-brief.com", role: "member" as const },
  { name: "Raphael Cullmann", email: "raphael@play-brief.com", role: "member" as const },
];

/** Local development data. Wipes every table first. Never reachable in production. */
export async function seedDev(env: Env) {
  const db = drizzle(env.DB, { schema });
  for (const t of ["audit_log", "notifications", "attachments", "activities", "content_posts", "tasks", "projects", "deals", "contacts", "companies", "members"]) {
    await db.run(sql.raw(`DELETE FROM ${t}`));
  }
  const now = new Date().toISOString();
  const ms: Member[] = DEV_MEMBERS.map((m, i) => ({
    id: newId(),
    createdAt: now,
    updatedAt: now,
    createdBy: null,
    archivedAt: null,
    name: m.name,
    email: m.email,
    role: m.role,
    color: MEMBER_COLORS[i],
    avatarUrl: null,
    prefs: { tourDone: true }, // the welcome tour would cover sample screens; replay it from the profile menu
  }));
  await db.insert(schema.members).values(ms);
  const [hannes, zaid, raphael] = ms;
  const as = (m: Member) => new Ctx(env, { memberId: m.id, type: "human", source: "ui" });
  const h = as(hannes);
  const z = as(zaid);
  const r = as(raphael);
  const today = h.today();
  const d = (n: number) => addDays(today, n);

  const storck = await createCompany(r, { name: "Storck", website: "storck.com", industry: "Confectionery", size: "5000+", source: "Trade fair", status: "lead", notes: "Interested in a kart racing game for their apprenticeship campaign." });
  const alpen = await createCompany(r, { name: "Alpenmilch", website: "alpenmilch.de", industry: "Food", size: "200-500", source: "Referral", status: "active client" });
  const nordwerk = await createCompany(r, { name: "Nordwerk Logistics", website: "nordwerk-logistics.de", industry: "Logistics", size: "1000-5000", source: "LinkedIn", status: "lead" });
  const klinikum = await createCompany(h, { name: "Klinikum Rheinland", website: "klinikum-rheinland.de", industry: "Healthcare", size: "1000-5000", source: "Inbound", status: "lead" });
  const weber = await createCompany(r, { name: "Messebau Weber", website: "messebau-weber.de", industry: "Trade fair stands", size: "50-200", source: "Partner", status: "active client" });
  await createCompany(h, { name: "Brauhaus Falk", website: "brauhaus-falk.de", industry: "Beverages", size: "50-200", source: "Cold outreach", status: "not a fit", notes: "No hiring budget this year." });

  await createContact(r, { companyId: storck.id, name: "Julia Brandt", role: "Head of Employer Branding", email: "j.brandt@storck.example" });
  await createContact(r, { companyId: alpen.id, name: "Markus Feld", role: "HR Director", email: "m.feld@alpenmilch.example" });
  await createContact(r, { companyId: nordwerk.id, name: "Sina Okafor", role: "Talent Acquisition Lead", email: "sina@nordwerk.example" });
  await createContact(h, { companyId: klinikum.id, name: "Dr. Petra Lang", role: "Head of Nursing Recruiting" });
  await createContact(r, { companyId: weber.id, name: "Tom Weber", role: "Managing Director", phone: "+49 211 555 0142" });

  const storckDeal = await createDeal(r, { companyId: storck.id, title: "Apprentice kart game", valueEur: 38000, offer: "KAS package", ownerId: raphael.id, nextStep: "Send pitch deck", nextStepDue: d(2), expectedClose: d(40) });
  await moveDealStage(r, storckDeal.id, "Call booked");
  const nordDeal = await createDeal(r, { companyId: nordwerk.id, title: "Warehouse shift simulator", valueEur: 24000, offer: "One-off", ownerId: raphael.id, nextStep: "Follow up on pricing", nextStepDue: d(-2) });
  await moveDealStage(r, nordDeal.id, "Pitch sent");
  await createDeal(h, { companyId: klinikum.id, title: "Nursing day-in-the-life game", valueEur: 45000, offer: "Subscription Plus", ownerId: hannes.id, nextStep: "Intro call with HR", nextStepDue: d(5) });
  const alpenDeal = await createDeal(r, { companyId: alpen.id, title: "Dairy tech recruiting game", valueEur: 29000, offer: "Subscription", ownerId: raphael.id });
  await moveDealStage(r, alpenDeal.id, "Won");
  const weberDeal = await createDeal(r, { companyId: weber.id, title: "Stand Shift for IAA", valueEur: 18000, offer: "Partner package", ownerId: zaid.id, nextStep: "Contract redlines", nextStepDue: d(1) });
  await moveDealStage(r, weberDeal.id, "Negotiation");
  await db.run(sql`UPDATE deals SET last_activity_at = ${addDays(today, -11) + "T09:00:00.000Z"} WHERE id = ${nordDeal.id}`);

  const alpenProject = await createProject(h, { name: "Alpenmilch recruiting game", companyId: alpen.id, dealId: alpenDeal.id, status: "in progress", startDate: d(-20), deadline: d(24) });
  const weberProject = await createProject(z, { name: "Stand Shift IAA edition", companyId: weber.id, status: "planned", startDate: d(10), deadline: d(60) });

  const t1 = await createTask(z, { title: "Build level 2 prototype", ownerId: zaid.id, dueDate: d(0), priority: "high", projectId: alpenProject.id });
  await createTask(h, { title: "Review game copy with Markus", ownerId: hannes.id, dueDate: d(0), projectId: alpenProject.id });
  await createTask(h, { title: "Send Storck deck", ownerId: zaid.id, dueDate: d(2), priority: "high", companyId: storck.id, dealId: storckDeal.id });
  await createTask(r, { title: "Chase Nordwerk on pricing", ownerId: raphael.id, dueDate: d(-2), priority: "high", dealId: nordDeal.id });
  await createTask(h, { title: "Write case study for Alpenmilch", ownerId: hannes.id, dueDate: d(-1), companyId: alpen.id });
  await createTask(r, { title: "Prepare Klinikum intro call", ownerId: hannes.id, dueDate: d(4), companyId: klinikum.id });
  await createTask(z, { title: "Playtest leaderboard", ownerId: zaid.id, dueDate: d(3), projectId: alpenProject.id });
  await createTask(h, { title: "Weekly pipeline review", ownerId: hannes.id, dueDate: d(1), recurrence: "weekly:1" });
  await createTask(r, { title: "Draft partner terms for stand builders", ownerId: raphael.id, dueDate: d(6) });
  await createTask(z, { title: "Asset list for IAA edition", ownerId: zaid.id, projectId: weberProject.id });
  await createTask(r, { title: "Update LinkedIn company page", ownerId: raphael.id });
  const done1 = await createTask(z, { title: "Fix mobile touch controls", ownerId: zaid.id, dueDate: d(-1), projectId: alpenProject.id });
  await completeTask(z, done1.id);
  const done2 = await createTask(r, { title: "Book Storck discovery call", ownerId: raphael.id, dueDate: d(-3), dealId: storckDeal.id });
  await completeTask(r, done2.id);
  const done3 = await createTask(h, { title: "Invoice Alpenmilch milestone 1", ownerId: hannes.id, dueDate: d(-2), companyId: alpen.id });
  await completeTask(h, done3.id);
  void t1;

  await logActivity(r, { type: "call", body: "Discovery call with Julia. They hire 120 apprentices a year and want something for the Ausbildungsmesse in March. Budget is approved in Q1.", companyId: storck.id, dealId: storckDeal.id, occurredAt: `${d(-3)}T10:30:00.000Z` });
  await logActivity(r, { type: "email", body: "Sent pricing for one-off and subscription. Sina will check with procurement.", companyId: nordwerk.id, dealId: nordDeal.id, occurredAt: `${d(-11)}T14:00:00.000Z` });
  await logActivity(h, { type: "meeting", body: "Kickoff in Munich. Agreed on three levels: milk reception, lab, logistics.", companyId: alpen.id, projectId: alpenProject.id, occurredAt: `${d(-20)}T09:00:00.000Z` });
  await logActivity(z, { type: "note", body: "Tom wants the IAA build reused for two more fairs in 2027.", companyId: weber.id, dealId: weberDeal.id });
  await db.run(sql`UPDATE deals SET last_activity_at = ${addDays(today, -11) + "T14:00:00.000Z"} WHERE id = ${nordDeal.id}`);

  await createContentPost(z, { title: "Behind the build: milk lab level", platform: "LinkedIn", ownerId: zaid.id, publishAt: `${d(1)}T09:00`, status: "drafting", copy: "How we turned a dairy lab into a 2 minute game." });
  await createContentPost(r, { title: "Why apprentices pick games over flyers", platform: "LinkedIn", ownerId: raphael.id, publishAt: `${d(3)}T08:30`, status: "scheduled" });
  await createContentPost(z, { title: "Gameplay reel: Stand Shift", platform: "Instagram", ownerId: zaid.id, publishAt: `${d(5)}T18:00`, status: "idea" });
  await createContentPost(h, { title: "Founder note: 2026 in numbers", platform: "LinkedIn", ownerId: hannes.id, publishAt: `${d(9)}T09:00`, status: "idea" });
  await createContentPost(z, { title: "15s teaser: kart prototype", platform: "TikTok", ownerId: zaid.id, publishAt: `${d(12)}T17:00`, status: "idea" });
  await createContentPost(r, { title: "Recap: trade fair season", platform: "LinkedIn", ownerId: raphael.id, publishAt: `${d(-4)}T09:00`, status: "posted", postedUrl: "https://www.linkedin.com/company/playbrief" });

  // A few Claude actions so the AI activity page is not empty.
  await runTool(env, hannes.id, TOOL_BY_NAME.get("get_overview")!, {});
  await runTool(env, hannes.id, TOOL_BY_NAME.get("create_task")!, { title: "Draft Storck game concept one-pager", ownerId: "Zaid", dueDate: d(3), companyId: "Storck" });
  await runTool(env, raphael.id, TOOL_BY_NAME.get("log_activity")!, { type: "note", body: "Julia asked whether the game can run on the fair's touch tables. Yes, it can.", companyId: "Storck" });
  await runTool(env, raphael.id, TOOL_BY_NAME.get("update_deal")!, { id: storckDeal.id, nextStep: "Send pitch deck and touch table demo", nextStepDue: d(2) });

  for (const c of [h, z, r]) await c.flush();
  return { members: ms.length, today };
}
