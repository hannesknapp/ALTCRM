# playbrief HQ

The internal operating system of [playbrief](https://play-brief.com): tasks, pipeline, clients, projects and content in one calm place. Claude is a first-class user: everything you can do in the app, Claude can do through the MCP server, and every Claude action is logged, visible and undoable.

- App: https://hq.play-brief.com
- MCP server (for Claude): https://hq.play-brief.com/mcp

## How it is built

One Cloudflare Worker serves the app, the API and the MCP server.

| Part | Choice |
| --- | --- |
| Frontend | React 19, Vite, TypeScript, Tailwind 4, Radix, Framer Motion (`motion`), cmdk, dnd-kit |
| API | Hono on Workers, Zod schemas shared with the frontend (`src/shared`) |
| Data | D1 (SQLite) with Drizzle, migrations in `migrations/` |
| Live sync | One Durable Object (`Workspace`) with hibernating WebSockets |
| Files | R2 (`playbrief-hq-files`) |
| Login | Cloudflare Access with one-time PIN. The Worker verifies `Cf-Access-Jwt-Assertion` |
| Claude | Remote MCP server with OAuth (`@cloudflare/workers-oauth-provider`), tokens in KV |
| Reminders | Cron Trigger every hour (from 8:00 Berlin time) |

```
src/
  app/        React app (pages, components, lib)
  shared/     types, Zod schemas, date and overview helpers used by app and worker
  worker/
    api/      REST API for the app
    mcp/      MCP tools, prompts, OAuth consent page
    services/ the one service layer: every write goes through here and into the audit log
    realtime/ Workspace Durable Object
    auth/     Cloudflare Access verification
    cron.ts   reminders
test/         Worker tests (every MCP tool, undo, HTTP auth)
e2e/          Playwright smoke tests
scripts/      setup-access.ts
docs/         decisions.md
```

## Local development

Needs Node 22.12 or newer.

```bash
npm install
cp .dev.vars.example .dev.vars
npm run db:migrate:local
npm run dev
```

Open http://localhost:5188. In dev mode there is no Access login: you are signed in by the `hq_dev_email` cookie. With the dev server running, load sample data:

```bash
npm run db:seed:local
```

Then sign in as one of the sample members, for example http://localhost:5188/dev/login?email=hannes@play-brief.com. The user menu has "Sign in as" to switch between members. The seed wipes the local database first.

Useful keys: `Cmd+K` or `/` to search, `C` to add a task, `G` then `H/T/P/C/R/O/A/S` to jump between screens.

## Tests

```bash
npm run typecheck
npm test            # Worker tests in workerd: every MCP tool, undo, archive, acceptance flow, HTTP auth
npm run test:e2e    # Playwright against the dev server (reseeds the local database)
```

CI (`.github/workflows/ci.yml`) runs all of these on every push and pull request.

## Configuration

Plain settings live in `wrangler.jsonc` under `vars`. Secrets are Wrangler secrets and never go into the repo.

| Name | Kind | What it is |
| --- | --- | --- |
| `APP_URL` | var | `https://hq.play-brief.com` |
| `MCP_RESOURCE` | var | `https://hq.play-brief.com/mcp` |
| `TIMEZONE` | var | `Europe/Berlin`. Due dates, "today" and reminders use it |
| `DEV_MODE` | var | `"false"` in production. `true` only in `.dev.vars` |
| `ACCESS_TEAM_DOMAIN` | var | Zero Trust team domain, now `hannes-fb7.cloudflareaccess.com` |
| `ACCESS_AUD` | var | Application Audience (AUD) tag of the "playbrief HQ" Access app |
| `ACCESS_POLICY_ID` | var | Optional. Empty today. Only for the invite sync below |
| `CF_ACCOUNT_ID` | var | Cloudflare account id |
| `OWNER_EMAIL` | secret | Email that becomes the owner on the very first login, when there are no members yet |
| `CF_API_TOKEN` | secret | Optional, not set today. With it and `ACCESS_POLICY_ID`, invites and removals are copied into an Access policy (needed only if the policy lists single emails) |

Bindings: `DB` (D1 `playbrief_hq`), `FILES` (R2 `playbrief-hq-files`), `OAUTH_KV` (KV for OAuth tokens), `WORKSPACE` (Durable Object), `AI` (Workers AI, used to read PDF and DOCX attachments).

## First deploy (one time)

1. Log in: `npx wrangler login`, or set `CLOUDFLARE_API_TOKEN`.
2. Create the resources (data stays in the EU) and put their ids into `wrangler.jsonc` (`database_id` for D1, `id` for `OAUTH_KV`):

   ```bash
   npx wrangler d1 create playbrief_hq --jurisdiction eu
   ```
   ```bash
   npx wrangler r2 bucket create playbrief-hq-files --jurisdiction eu
   ```
   ```bash
   npx wrangler kv namespace create OAUTH_KV
   ```

3. Turn on Cloudflare Zero Trust once in the dashboard (free plan is enough) and pick a team name. (Done: the account already had it.)
4. Create two Access applications in Zero Trust > Access controls > Applications (done, in the dashboard):
   - **playbrief HQ**: self-hosted, destination `hq.play-brief.com`, session 1 month, with the reusable policy **playbrief HQ: sign in** (Allow, include "Emails ending in" `@play-brief.com`).
   - **playbrief HQ: Claude connector**: self-hosted, destinations `hq.play-brief.com/mcp`, `/mcp/*`, `/oauth/*` and `/.well-known/*`, with the policy **playbrief HQ: public OAuth endpoints** (Bypass, include Everyone). Claude cannot pass Access; these paths are protected by OAuth in the Worker. `/authorize` stays behind Access.

   Put the team domain and the "playbrief HQ" app's AUD tag into `wrangler.jsonc`. `npm run setup:access` can build the same setup with an API token, for example in another account.
5. Set the owner email (never commit it):

   ```bash
   npx wrangler secret put OWNER_EMAIL
   ```

6. Create the tables and deploy. The custom domain `hq.play-brief.com` is attached by the `routes` entry in `wrangler.jsonc` (the `play-brief.com` zone must be in the same Cloudflare account):

   ```bash
   npm run db:migrate:remote
   ```
   ```bash
   npm run deploy
   ```

7. Open https://hq.play-brief.com, sign in with the `OWNER_EMAIL` address and invite the others in Settings > Members. Anyone with an @play-brief.com email can get past the Cloudflare login, and HQ then lets in only invited members. Someone outside play-brief.com also needs adding to the "playbrief HQ: sign in" policy in the dashboard.

## Deploying changes

```bash
npm run db:migrate:remote
```
```bash
npm run deploy
```

Run the migration only when `migrations/` changed. New migrations come from `npm run db:generate` after editing `src/worker/db/schema.ts`.

## Connect to Claude

Every member connects their own Claude account. Claude then acts with that member's permissions, and its actions show up in AI activity as "Claude (via name)".

1. In claude.ai open **Settings > Connectors** and choose **Add custom connector**.
2. Name it `playbrief HQ` and paste `https://hq.play-brief.com/mcp`.
3. Click **Connect**. Sign in with your play-brief email (Access one-time PIN) and approve on the HQ consent screen.
4. In a chat, turn on playbrief HQ in the tools menu and ask, for example "What's on my plate today?"

Claude Code:

```bash
claude mcp add --transport http playbrief-hq https://hq.play-brief.com/mcp
```

Settings > Connect Claude in the app shows the same steps with the right URL.

### What Claude can do

34 tools: `whoami`, `get_overview`, `search`, tasks (`list_tasks`, `create_task`, `update_task`, `complete_task`, `reopen_task`, `archive_task`), deals (`list_deals`, `get_deal`, `create_deal`, `update_deal`, `move_deal_stage`), companies and contacts, projects, content posts, `log_activity`, `list_activities`, `archive_item`, `list_ai_activity`, `undo_action`, `list_attachments`, `get_attachment_text`. Prompts: `daily_standup`, `prep_call`, `log_call`.

Rules: Claude never hard-deletes (only archives), every call is written to the audit log with the member it acts for, every write is pushed live to open browsers, and Claude can only undo Claude's own actions. People can undo any Claude action in AI activity.
