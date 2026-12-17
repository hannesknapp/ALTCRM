import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler, getMcpAuthContext } from "agents/mcp/server";
import { env as workerEnv } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import { z, ZodError } from "zod";
import * as schema from "../db/schema";
import { members } from "../db/schema";
import { eq } from "drizzle-orm";
import type { Member } from "@shared/types";
import { AppError, Ctx } from "../services/core";
import { Presenter } from "../services/present";
import { TOOLS, type ToolDef } from "./tools";

export interface McpProps {
  memberId: string;
  email: string;
}

/**
 * Run one tool as Claude for a member: validate, run through the shared service layer, log to the
 * audit log (reads too, so the AI activity feed shows everything), then broadcast to open browsers.
 * The MCP handler and the tests both go through here.
 */
export async function runTool(env: Env, memberId: string, t: ToolDef, rawArgs: unknown) {
  const db = drizzle(env.DB, { schema });
  const member = (await db.select().from(members).where(eq(members.id, memberId)).limit(1))[0] as Member | undefined;
  if (!member || member.archivedAt) throw new AppError(403, "This Claude connection belongs to someone who is no longer a member");
  const input = t.input.parse(rawArgs ?? {});
  const ctx = new Ctx(env, { memberId, type: "claude", source: "mcp", toolName: t.name });
  const p = await Presenter.create(ctx);
  const result = await t.run(ctx, input, p);
  if (t.annotations.readOnlyHint) {
    await ctx.audit({
      entityType: "-",
      entityId: "-",
      action: "read",
      summary: readSummary(t, input, result),
    });
  }
  await ctx.flush();
  return result;
}

function readSummary(t: ToolDef, input: Record<string, unknown>, result: unknown): string {
  const args = Object.entries(input)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`)
    .join(", ");
  const count =
    result && typeof result === "object" && "count" in result
      ? ` (${(result as { count: number }).count} results)`
      : Array.isArray(result)
        ? ` (${result.length} results)`
        : "";
  return `${t.title}${args ? ` | ${args}` : ""}${count}`.slice(0, 300);
}

function errorText(err: unknown) {
  if (err instanceof ZodError) return `Invalid input: ${err.issues.map((i) => `${i.path.join(".") || "input"} ${i.message}`).join("; ")}`;
  if (err instanceof AppError) return err.message;
  console.error(err);
  return "Something went wrong on the playbrief HQ side.";
}

const INSTRUCTIONS = `playbrief HQ is the operating system of playbrief, an AI advergame agency (Hannes, Zaid, Raphael).
It holds tasks, the sales pipeline (deals), clients (companies and contacts), delivery projects, social media content and timelines.
You act for the member who connected you. Every write is logged as Claude on the AI activity page and can be undone there.
Tips: call whoami or get_overview first. Members can be named by first name. Companies can be named instead of ids.
Dates are YYYY-MM-DD in Berlin time. Results include app URLs: link to them when you mention items. Nothing can be hard deleted; use archive_task or archive_item.`;

export function createServer(memberId: string) {
  const server = new McpServer({ name: "playbrief HQ", version: "1.0.0" }, { instructions: INSTRUCTIONS });

  for (const t of TOOLS) {
    server.registerTool(
      t.name,
      { title: t.title, description: t.description, inputSchema: t.input, annotations: { title: t.title, ...t.annotations } },
      async (args: unknown) => {
        try {
          const result = await runTool(workerEnv as Env, memberId, t, args);
          return { content: [{ type: "text" as const, text: JSON.stringify(result) }] };
        } catch (err) {
          return { isError: true, content: [{ type: "text" as const, text: errorText(err) }] };
        }
      },
    );
  }

  server.registerPrompt(
    "daily_standup",
    {
      title: "Daily stand-up",
      description: "Overview of the team's day with suggested priorities per member.",
    },
    () => ({
      messages: [
        {
          role: "user" as const,
          content: {
            type: "text" as const,
            text: `Run our daily stand-up for playbrief HQ.
1. Call get_overview.
2. Per member: what is overdue, what is due today, what is next this week. Be brief, one line per task.
3. Flag deals with an overdue next step or no activity for 7+ days, and posts going out in the next 2 days that are not ready.
4. Suggest the top 3 priorities for each member, with one sentence of reasoning each.
5. Ask whether to create, reassign or reschedule anything. Do not change data before I confirm.
Link items with their URLs.`,
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    "prep_call",
    {
      title: "Prepare a call",
      description: "A short brief on a company before a call: timeline, deals, open tasks and talking points.",
      argsSchema: z.object({ company: z.string().describe("Company name or id") }),
    },
    ({ company }) => ({
      messages: [
        {
          role: "user" as const,
          content: {
            type: "text" as const,
            text: `Prepare me for a call with ${company}.
Call get_company for "${company}" (and get_deal for its open deals if needed). Then write a one-screen brief:
- Who they are (facts, contacts and their roles)
- Where we stand: deal stage, value, offer, next step, how long since the last touch
- What happened so far (timeline, newest first, max 6 bullets)
- Open tasks on our side
- 3 to 5 talking points and 2 questions to ask
- Risks or open questions
If attached files look relevant (for example a pitch deck), read them with get_attachment_text.`,
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    "log_call",
    {
      title: "Log a call",
      description: "Turn raw call notes into a timeline entry, follow-up tasks and deal updates.",
      argsSchema: z.object({
        company: z.string().describe("Company name or id"),
        notes: z.string().describe("Raw notes from the call"),
      }),
    },
    ({ company, notes }) => ({
      messages: [
        {
          role: "user" as const,
          content: {
            type: "text" as const,
            text: `Here are raw notes from a call with ${company}:

${notes}

1. Call get_company for "${company}" to see its deals and contacts.
2. Draft: (a) a clean call summary for the timeline, (b) follow-up tasks with owner, due date and priority, (c) any deal changes (next step, next step due, stage, value), (d) new contacts.
3. Show me the draft in a compact list and wait for my OK.
4. After my OK: log_activity (type 'call'), create_task for each follow-up, update_deal / move_deal_stage, create_contact. Then list what you did with links.`,
          },
        },
      ],
    }),
  );

  return server;
}

export const mcpHandler = createMcpHandler(
  () => {
    const props = getMcpAuthContext()?.props as McpProps | undefined;
    return createServer(props?.memberId ?? "");
  },
  {
    route: "/mcp",
    allowedHostnames: ["hq.play-brief.com", "localhost", "127.0.0.1"],
    allowedOriginHostnames: ["hq.play-brief.com", "claude.ai", "claude.com", "localhost", "127.0.0.1"],
  },
);
