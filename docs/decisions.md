# Decisions

Non-obvious choices, newest at the bottom of each section. When something in the brief was ambiguous, the simplest option that keeps the UI clean was picked and written down here.

## Platform and libraries

- **MCP server is stateless (`createMcpHandler` from `agents/mcp/server` + MCP SDK v2).** `McpAgent` is deprecated in agents 0.37. A stateless Streamable HTTP handler needs no Durable Object per session and fits "one Worker". The member id comes from the OAuth grant props (`getMcpAuthContext`).
- **OAuth with `@cloudflare/workers-oauth-provider`.** It serves dynamic client registration, PKCE, token refresh and the RFC 9728 resource metadata that claude.ai needs. Tokens live in `OAUTH_KV`. Access token 1 hour, refresh token 90 days (30 days idle). The consent page is our own (`/authorize`, behind Access), so a member must be signed in to HQ to connect Claude. The library keeps consent state itself, so no extra consent secret is needed.
- **Access bypass only for `/mcp`, `/oauth/*`, `/.well-known/*`.** claude.ai cannot pass Access. These paths are protected by OAuth bearer tokens instead. `/authorize` stays behind Access.
- **`@cloudflare/vite-plugin` pinned to 1.x.** 2.x requires a new `cloudflare.config.ts` instead of `wrangler.jsonc`; 1.x keeps the standard Wrangler config that the deploy docs and `wrangler d1` commands expect.
- **Pins:** TypeScript 5.9, Hono 4, React Router 7, Vitest 4 (the Workers test plugin needs `^4.1`). Newer majors were available but not needed.
- **Worker tests use `@cloudflare/vitest-plugin`.** `@cloudflare/vitest-pool-workers` was renamed and is deprecated.
- **Local dev uses no remote bindings.** The AI binding is only used to read PDF/DOCX attachments, so local dev starts without a Cloudflare login; reading PDF/DOCX text works only when deployed (or with `HQ_REMOTE_BINDINGS=true npm run dev`).
- **Dev server on port 5188** (5173 is often taken by other projects).
- **Playwright uses the installed Google Chrome locally** and Playwright's Chromium in CI, so a local run needs no browser download.

## Data

- **ULIDs as ids, ISO strings for timestamps, `YYYY-MM-DD` for dates.** Simple to sort and read in D1 and in Claude's tool results.
- **Content publish time is Berlin wall time** (`YYYY-MM-DD` or `YYYY-MM-DDTHH:mm`), not UTC. A post "at 9:00" stays at 9:00 across daylight saving and is what people mean when they plan.
- **"Today", due dates and reminders use `TIMEZONE` (Europe/Berlin)**, on the server and in the app.
- **Owner bootstrap with `OWNER_EMAIL`.** On an empty database the first login with that email creates the owner. After that only invites add members.
- **Removing a member archives them.** Their tasks, history and audit entries keep their name. Their Claude connection stops working at once because every tool call checks that the member is active.
- **Dev seed emails (`@play-brief.com`) are placeholders.** Real emails come from the invite in Settings.

- **D1 and R2 use the EU jurisdiction**, like the other playbrief databases in the account. Client contacts are personal data, so they stay in the EU.

## Audit log and undo

- **One user action = one root audit entry, side effects are children** (for example a stage change and its timeline entry). Undo reverts the whole group.
- **Undo restores only fields nobody changed since.** If a person edited the same field after Claude, that field is kept and reported as a conflict. Undoing a create archives the item.
- **Claude can only undo Claude's actions** (`undo_action`). People can undo any Claude action in AI activity.
- **Claude's read calls are logged too** (action `read`), so the feed can show every Claude action. AI activity hides them by default ("Include reads" shows them).
- **No hard delete over MCP.** `archive_item` and `archive_task` archive. Hard delete exists only in the UI, for owners, behind a browser confirmation ("Delete for good").
- **One generic `archive_item` tool** instead of one archive tool per type, to keep the tool list short for Claude. Tasks keep `archive_task` because they are the most common case.
- **Member management is human only.** Inviting and removing members is not available to Claude.

## App

- **Home "This week" means the next 7 days** and is labeled "Next 7 days", so a Friday still shows Monday's work.
- **Mine/Team on Home and List/Board on Tasks are remembered per browser** (localStorage). Task filters live in the URL so a filtered view can be shared.
- **Panels are URL driven** (`?task=`, `?deal=`, `?post=`): every item has a link, the back button closes the panel.
- **Live sync refetches instead of patching.** The Durable Object broadcasts "these entity types changed" and the app refetches those queries. The data is small, so this is simpler and never drifts. Measured under 2 seconds end to end in the smoke test.
- **Browser push is the Notification API while HQ is open in a tab.** True Web Push (service worker, VAPID keys) is a Phase 3 item; the in-app bell covers everything else.
- **Reminders run hourly from 8:00 Berlin time** with a dedupe key per item and day, so nobody gets the same reminder twice. Stale deal reminders repeat weekly.
- **Stale deal = no activity or stage change for 7 days.**
- **Attachments up to 25 MB** on companies, deals and projects. Text files are read directly; PDF and DOCX go through Workers AI `toMarkdown`.
- **Content calendar puts the Unscheduled list below the calendar under 1280px** so the week always fits.
- **Copy uses `|` as separator and no em dashes**, as the brief asks.
- **Welcome tour is a card in the corner, not spotlights.** On a member's first visit a seven-step card walks through Home, Tasks, Pipeline, Clients, AI activity and search while the app moves to each real page behind it. Spotlight tours break when layouts change and cover what they explain. Finishing or skipping sets `prefs.tourDone`; it can be replayed from the profile menu or Settings > Profile. Dev seed members start with the tour done so sample screens and tests stay uncovered.
- **The intro is code, not a video file.** Hannes asked for an intro video before entering HQ. It is built with the same animation library as the app: the "pb." mark draws itself, fills, the dot drops in, "playbrief. HQ" slides out, and the dot opens into the app. A video would be several MB to download before HQ shows, blurry on large screens, and unable to reveal the live app behind it. It plays once per browser tab (about 3.5 seconds), any click or key skips it, and it stays off for reduced motion and automated browsers. Members can replay it or turn it off in Settings > Profile; the off switch is stored per browser, since it is a device preference. The welcome tour waits until it is done.
- **The logo is traced from play-brief.com.** The mark in `Logo.tsx` was traced from the site's `icon.png` into one SVG path plus a separate dot, so it stays sharp at any size and the dot can animate on its own. The sidebar shows the bare mark next to the wordmark; the dark tile version is the favicon.

## Deploy

- **First deploy without file storage.** R2 was not enabled in the Cloudflare account, which needs the owner to accept billing in the dashboard. The R2 binding is left out of `wrangler.jsonc` until then and uploads answer with a clear message. Local dev and tests still get a local bucket.
- **Access lets in emails ending in @play-brief.com, and HQ decides who is a member.** The brief asked for invites to sync into an Access policy with an API token. Hannes chose not to manage a token, so the policy allows the whole play-brief.com domain and the Worker refuses anyone who is not an active member ("Not a member yet", and the MCP consent page refuses too). Strangers never get a one-time code and never take one of the 50 free Zero Trust seats. Inviting someone with an outside email means adding them to the policy in the dashboard. The sync code stays and switches on when `CF_API_TOKEN` and `ACCESS_POLICY_ID` are set; until then Settings hides "Sync now".
- **The Access apps were made in the dashboard, not with `npm run setup:access`.** `wrangler login` cannot manage Access and the dashboard's own API refuses scripted writes, so the apps were clicked together with the same names and values the script uses. The script stays for rebuilding the setup.
- **A page that fails to load reloads itself once.** Right after a deploy, a browser can still get the previous page, which asks for a script file the new version no longer has; with single-page fallback Cloudflare answers that request with the HTML page, so the script fails and the screen stays empty. A small check in `index.html` reloads when one of the app's own `/assets/` scripts fails to load, at most once in 10 seconds (kept in sessionStorage so it can never loop), which fetches the current version. A first version allowed one reload per app start and looped in local dev while Vite was rebuilding its dependencies, so the limit is now time-based. Making missing `/assets/*` answer 404 would need the Worker in front of every asset request, which costs more than it gives.
- **The app was deployed before Access was configured.** Without `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` the Worker rejects every API call (401), so nothing is exposed in between.

- **No automatic deploy from CI.** CI checks typecheck, tests and build. Deploys and production migrations are run by hand (`npm run db:migrate:remote`, `npm run deploy`) after Hannes says go.
