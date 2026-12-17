import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { runTool } from "../src/worker/mcp/server";
import { TOOLS, TOOL_BY_NAME } from "../src/worker/mcp/tools";
import { AppError, Ctx } from "../src/worker/services/core";
import { completeTask } from "../src/worker/services/tasks";
import { auditFor, seed, type Fixtures } from "./fixtures";

type Args = unknown;
interface Case {
  /** Valid arguments. May prepare state first. */
  valid: (f: Fixtures) => Args | Promise<Args>;
  /** Arguments the input schema must reject. */
  invalid: (f: Fixtures) => Args;
  /** Optional check of the result. */
  check?: (result: unknown, f: Fixtures) => void | Promise<void>;
}

const claudeCreateTask = async (f: Fixtures) => {
  await runTool(env, f.zaid.id, TOOL_BY_NAME.get("create_task")!, { title: "Draft concept one-pager" });
  return (await auditFor("create_task"))[0].id;
};

/** One case per MCP tool. The coverage test below fails when a tool has no case. */
const CASES: Record<string, Case> = {
  whoami: { valid: () => ({}), invalid: () => "me", check: (r, f) => expect(JSON.stringify(r)).toContain(f.zaid.email) },
  get_overview: { valid: () => ({}), invalid: () => 42 },
  search: { valid: () => ({ query: "Storck" }), invalid: () => ({ query: "" }), check: (r) => expect((r as unknown[]).length).toBeGreaterThan(0) },
  list_tasks: { valid: () => ({ owner: "Zaid", status: "open" }), invalid: () => ({ status: "finished" }), check: (r) => expect((r as { count: number }).count).toBe(1) },
  create_task: {
    valid: () => ({ title: "Prepare Nordwerk follow-up", ownerId: "Zaid", companyId: "Storck", dueDate: "2026-12-19" }),
    invalid: () => ({ title: "" }),
  },
  update_task: { valid: (f) => ({ id: f.task.id, dueDate: "2026-12-20" }), invalid: (f) => ({ id: f.task.id, dueDate: "next friday" }) },
  complete_task: { valid: (f) => ({ id: f.task.id }), invalid: () => ({}) },
  reopen_task: {
    valid: async (f) => {
      await completeTask(new Ctx(env, { memberId: f.owner.id, type: "human", source: "ui" }), f.task.id);
      return { id: f.task.id };
    },
    invalid: () => ({ id: "" }),
  },
  archive_task: { valid: (f) => ({ id: f.task.id }), invalid: () => ({ id: 7 }) },
  list_deals: { valid: () => ({ openOnly: true }), invalid: () => ({ stage: "Closed" }) },
  get_deal: { valid: (f) => ({ id: f.deal.id }), invalid: () => ({}) },
  create_deal: { valid: () => ({ title: "Recruiting game 2027", companyId: "Storck", valueEur: 25000 }), invalid: () => ({ title: "Game", valueEur: -5 }) },
  update_deal: { valid: (f) => ({ id: f.deal.id, nextStep: "Call Julia" }), invalid: (f) => ({ id: f.deal.id, valueEur: "lots" }) },
  move_deal_stage: { valid: (f) => ({ id: f.deal.id, stage: "Pitch sent" }), invalid: (f) => ({ id: f.deal.id, stage: "Done" }) },
  list_companies: { valid: () => ({ status: "lead" }), invalid: () => ({ status: "customer" }) },
  get_company: { valid: () => ({ company: "Storck" }), invalid: () => ({}) },
  create_company: { valid: () => ({ name: "Nordwerk Logistics" }), invalid: () => ({ name: "" }) },
  update_company: { valid: (f) => ({ company: f.company.id, industry: "Confectionery" }), invalid: (f) => ({ company: f.company.id, website: 42 }) },
  create_contact: { valid: () => ({ companyId: "Storck", name: "Max Weber" }), invalid: () => ({ name: "" }) },
  update_contact: { valid: (f) => ({ id: f.contact.id, role: "HR Director" }), invalid: () => ({ role: "HR" }) },
  list_projects: { valid: () => ({}), invalid: () => ({ status: "finished" }) },
  get_project: { valid: (f) => ({ id: f.project.id }), invalid: () => ({}) },
  create_project: { valid: () => ({ name: "Nordwerk game", companyId: "Storck" }), invalid: () => ({ name: "" }) },
  update_project: { valid: (f) => ({ id: f.project.id, status: "in progress" }), invalid: (f) => ({ id: f.project.id, status: "done" }) },
  list_content: { valid: () => ({ platform: "LinkedIn" }), invalid: () => ({ platform: "Myspace" }) },
  create_content_post: { valid: () => ({ title: "Gameplay reel", platform: "Instagram", publishAt: "2026-12-22T10:00" }), invalid: () => ({ title: "Reel", platform: "Myspace" }) },
  update_content_post: { valid: (f) => ({ id: f.post.id, status: "drafting" }), invalid: (f) => ({ id: f.post.id, status: "viral" }) },
  log_activity: { valid: () => ({ type: "call", body: "Called Julia, deck received well.", companyId: "Storck" }), invalid: () => ({ type: "tweet", body: "Hi", companyId: "Storck" }) },
  list_activities: { valid: () => ({ companyId: "Storck" }), invalid: () => ({ limit: 0 }) },
  archive_item: { valid: (f) => ({ type: "contact", id: f.contact.id }), invalid: (f) => ({ type: "member", id: f.zaid.id }) },
  list_ai_activity: { valid: () => ({}), invalid: () => ({ limit: 1000 }) },
  undo_action: { valid: async (f) => ({ auditId: await claudeCreateTask(f) }), invalid: () => ({ auditId: "" }) },
  list_attachments: { valid: () => ({ entityType: "company", entityId: "Storck" }), invalid: () => ({ entityType: "member" }) },
  get_attachment_text: {
    valid: (f) => ({ id: f.attachment.id }),
    invalid: () => ({}),
    check: (r) => expect(JSON.stringify(r)).toContain("Kart racing"),
  },
};

let f: Fixtures;
beforeEach(async () => {
  f = await seed();
});

it("has a test case for every MCP tool", () => {
  expect(Object.keys(CASES).sort()).toEqual(TOOLS.map((t) => t.name).sort());
});

it("offers no hard delete over MCP", () => {
  for (const t of TOOLS) expect(t.name).not.toMatch(/delete|destroy|purge|remove/);
});

it("annotates every tool consistently", () => {
  for (const t of TOOLS) {
    expect(t.description.length, t.name).toBeGreaterThan(30);
    expect(typeof t.annotations.readOnlyHint, t.name).toBe("boolean");
    if (/^(list_|get_|search|whoami)/.test(t.name)) expect(t.annotations.readOnlyHint, t.name).toBe(true);
    else expect(t.annotations.readOnlyHint, t.name).toBe(false);
    if (t.annotations.readOnlyHint) expect(t.annotations.destructiveHint, t.name).toBe(false);
  }
});

describe.each(TOOLS.map((t) => [t.name, t] as const))("%s", (name, tool) => {
  const c = CASES[name];

  it("rejects invalid input without writing anything", async () => {
    if (!c) return;
    const before = (await auditFor(name)).length;
    await expect(runTool(env, f.zaid.id, tool, c.invalid(f))).rejects.toBeInstanceOf(ZodError);
    expect((await auditFor(name)).length).toBe(before);
  });

  it("refuses a removed member's Claude connection", async () => {
    if (!c) return;
    const args = await c.valid(f);
    const before = (await auditFor(name)).length;
    const err = await runTool(env, f.gone.id, tool, args).catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).status).toBe(403);
    expect((await auditFor(name)).length).toBe(before);
  });

  it("runs as Claude for the member and writes an audit entry", async () => {
    if (!c) return;
    const args = await c.valid(f);
    const result = await runTool(env, f.zaid.id, tool, args);
    expect(result).toBeDefined();
    await c.check?.(result, f);
    const [entry] = await auditFor(name);
    expect(entry, "audit entry").toBeDefined();
    expect(entry.actorType).toBe("claude");
    expect(entry.actorMemberId).toBe(f.zaid.id);
    expect(entry.source).toBe("mcp");
    expect(entry.summary).toBeTruthy();
    if (tool.annotations.readOnlyHint) expect(entry.action).toBe("read");
    else expect(entry.action).not.toBe("read");
  });
});
