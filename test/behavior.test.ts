import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { runTool } from "../src/worker/mcp/server";
import { TOOL_BY_NAME } from "../src/worker/mcp/tools";
import { AppError, Ctx } from "../src/worker/services/core";
import { undoAction } from "../src/worker/services/audit";
import { updateTask } from "../src/worker/services/tasks";
import { auditFor, seed, type Fixtures } from "./fixtures";

const call = (memberId: string, name: string, args: unknown) => runTool(env, memberId, TOOL_BY_NAME.get(name)!, args);
const row = <T = Record<string, unknown>>(table: string, id: string) => env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(id).first<T>();
const human = (memberId: string) => new Ctx(env, { memberId, type: "human", source: "ui" });

let f: Fixtures;
beforeEach(async () => {
  f = await seed();
});

describe("acceptance flow", () => {
  it("creates a task for Zaid, moves a deal, logs a call and completes a task, all undoable", async () => {
    const created = (await call(f.owner.id, "create_task", { title: "Send Storck deck friday", ownerId: "Zaid", companyId: "Storck" })) as { item: { id: string; owner: string } };
    expect(created.item.owner).toBe("Zaid Aboobacker");
    await call(f.owner.id, "move_deal_stage", { id: f.deal.id, stage: "Pitch sent" });
    await call(f.owner.id, "log_activity", { type: "call", body: "Called Julia. She wants the deck by Friday.", companyId: "Storck" });
    await call(f.owner.id, "complete_task", { id: f.task.id });

    expect((await row<{ stage: string }>("deals", f.deal.id))?.stage).toBe("Pitch sent");
    expect((await row<{ status: string }>("tasks", f.task.id))?.status).toBe("done");
    const notes = await env.DB.prepare("SELECT * FROM notifications WHERE member_id = ? AND type = 'task_assigned'").bind(f.zaid.id).all();
    expect(notes.results.length).toBeGreaterThan(0);

    // Each action is one undoable root entry.
    for (const tool of ["create_task", "move_deal_stage", "log_activity", "complete_task"]) {
      const [entry] = await auditFor(tool);
      await undoAction(human(f.owner.id), entry.id);
    }
    expect((await row<{ archived_at: string | null }>("tasks", created.item.id))?.archived_at).not.toBeNull();
    expect((await row<{ stage: string }>("deals", f.deal.id))?.stage).toBe("Call booked");
    expect((await row<{ status: string }>("tasks", f.task.id))?.status).not.toBe("done");
  });
});

describe("deals", () => {
  it("needs a reason for Lost", async () => {
    const err = await call(f.zaid.id, "move_deal_stage", { id: f.deal.id, stage: "Lost" }).catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).status).toBe(400);
    expect((await row<{ stage: string }>("deals", f.deal.id))?.stage).toBe("Call booked");
  });

  it("writes a stage change to the timeline as a side effect of the same action", async () => {
    await call(f.zaid.id, "move_deal_stage", { id: f.deal.id, stage: "Negotiation" });
    const [root] = await auditFor("move_deal_stage");
    const kids = await env.DB.prepare("SELECT * FROM audit_log WHERE parent_id = ?").bind(root.id).all<{ entity_type: string }>();
    expect(kids.results.some((k) => k.entity_type === "activity")).toBe(true);
    const acts = await env.DB.prepare("SELECT * FROM activities WHERE deal_id = ? AND type = 'stage change'").bind(f.deal.id).all();
    expect(acts.results.length).toBe(1);
  });
});

describe("archive, never delete", () => {
  it("archive_item keeps the row and undo restores it", async () => {
    await call(f.zaid.id, "archive_item", { type: "company", id: f.company.id });
    const archived = await row<{ archived_at: string | null }>("companies", f.company.id);
    expect(archived).not.toBeNull();
    expect(archived?.archived_at).not.toBeNull();
    const [entry] = await auditFor("archive_item");
    await call(f.zaid.id, "undo_action", { auditId: entry.id });
    expect((await row<{ archived_at: string | null }>("companies", f.company.id))?.archived_at).toBeNull();
  });
});

describe("undo", () => {
  it("restores changed fields and marks the entry undone", async () => {
    await call(f.zaid.id, "update_task", { id: f.task.id, title: "Send the final Storck deck", priority: "high" });
    const [entry] = await auditFor("update_task");
    await call(f.owner.id, "undo_action", { auditId: entry.id });
    const t = await row<{ title: string; priority: string }>("tasks", f.task.id);
    expect(t?.title).toBe("Send Storck deck");
    expect(t?.priority).toBe("normal");
    const [after] = await auditFor("update_task");
    expect(after.undoneAt).not.toBeNull();
    expect(after.undoneBy).toBe(f.owner.id);
  });

  it("keeps a later human edit instead of overwriting it", async () => {
    await call(f.zaid.id, "update_task", { id: f.task.id, dueDate: "2026-12-20", title: "Send deck v2" });
    await updateTask(human(f.owner.id), f.task.id, { dueDate: "2026-12-22" });
    const [entry] = await auditFor("update_task");
    const res = (await undoAction(human(f.owner.id), entry.id)) as { conflicts: string[] };
    expect(res.conflicts.length).toBe(1);
    const t = await row<{ title: string; due_date: string }>("tasks", f.task.id);
    expect(t?.due_date).toBe("2026-12-22");
    expect(t?.title).toBe("Send Storck deck");
  });

  it("does not let Claude undo a human's action", async () => {
    await updateTask(human(f.owner.id), f.task.id, { title: "Changed by Hannes" });
    const { results } = await env.DB.prepare("SELECT id FROM audit_log WHERE actor_type = 'human' AND entity_id = ? AND action = 'update'").bind(f.task.id).all<{ id: string }>();
    const err = await call(f.zaid.id, "undo_action", { auditId: results[0].id }).catch((e) => e);
    expect((err as AppError).status).toBe(403);
    expect((await row<{ title: string }>("tasks", f.task.id))?.title).toBe("Changed by Hannes");
  });

  it("cannot undo twice", async () => {
    await call(f.zaid.id, "update_task", { id: f.task.id, title: "x" });
    const [entry] = await auditFor("update_task");
    await call(f.zaid.id, "undo_action", { auditId: entry.id });
    const err = await call(f.zaid.id, "undo_action", { auditId: entry.id }).catch((e) => e);
    expect((err as AppError).status).toBe(400);
  });
});

describe("recurring tasks", () => {
  it("creates the next one when Claude completes a weekly task", async () => {
    const r = (await call(f.zaid.id, "create_task", { title: "Weekly pipeline review", dueDate: "2026-12-17", recurrence: "weekly:4" })) as { item: { id: string } };
    await call(f.zaid.id, "complete_task", { id: r.item.id });
    const next = await env.DB.prepare("SELECT due_date FROM tasks WHERE title = 'Weekly pipeline review' AND status != 'done'").all<{ due_date: string }>();
    expect(next.results.map((x) => x.due_date)).toEqual(["2026-12-24"]);
  });
});
