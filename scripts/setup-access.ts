/**
 * Sets up Cloudflare Access for playbrief HQ. Safe to run again: it finds what exists and updates it.
 * The live setup was made by hand in the dashboard with the same names and values (docs/decisions.md),
 * so this is only needed to rebuild it, for example in another account.
 *
 *   npm run setup:access                  (asks for the token, shows the plan, asks to continue)
 *   npm run setup:access -- --dry-run      (shows the plan, changes nothing)
 *   CLOUDFLARE_API_TOKEN=... npm run setup:access -- --yes   (no questions)
 *
 * What it does:
 *   1. Makes sure the One-time PIN login method exists.
 *   2. Creates or updates the reusable "playbrief HQ: sign in" allow policy: emails ending in
 *      @play-brief.com (ALLOWED_DOMAIN). HQ itself then lets in only invited members.
 *   3. Creates or updates the Access app for the whole domain (login required).
 *   4. Creates or updates a second app that bypasses Access for /mcp, /oauth and /.well-known,
 *      so claude.ai can reach the MCP server. Those paths are protected by OAuth in the Worker.
 *      /authorize stays behind Access: that is where a member signs in before approving Claude.
 *   5. Prints ACCESS_TEAM_DOMAIN and ACCESS_AUD for wrangler.jsonc.
 *
 * Token permissions: Account > Access: Apps and Policies > Edit, Access: Organizations, Identity
 * Providers, and Groups > Edit.
 */
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";

const DRY = process.argv.includes("--dry-run");
const YES = process.argv.includes("--yes");
const DOMAIN = process.env.HQ_DOMAIN ?? "hq.play-brief.com";
const ACCOUNT = process.env.CF_ACCOUNT_ID ?? readAccountId();

// Ask for what is missing when run by hand, so nobody has to edit a command line.
const rl = process.stdin.isTTY ? createInterface({ input: process.stdin, output: process.stdout }) : null;
const ask = async (q: string) => (rl ? (await rl.question(q)).trim() : "");

let TOKEN = process.env.CLOUDFLARE_API_TOKEN ?? process.env.CF_API_TOKEN ?? "";
if (!TOKEN) TOKEN = await ask("Cloudflare API token with Access edit rights: ");
const ALLOWED_DOMAIN = (process.env.ALLOWED_DOMAIN ?? "play-brief.com").replace(/^@/, "").toLowerCase();

const APP_NAME = "playbrief HQ";
const BYPASS_APP_NAME = "playbrief HQ: Claude connector";
const POLICY_NAME = "playbrief HQ: sign in";
const BYPASS_POLICY_NAME = "playbrief HQ: public OAuth endpoints";
const BYPASS_PATHS = ["/mcp", "/mcp/*", "/oauth/*", "/.well-known/*"];

function readAccountId(): string | undefined {
  try {
    const raw = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
    return /"account_id"\s*:\s*"([0-9a-f]{32})"/.exec(raw)?.[1] ?? /"CF_ACCOUNT_ID"\s*:\s*"([0-9a-f]{32})"/.exec(raw)?.[1];
  } catch {
    return undefined;
  }
}

function fail(msg: string): never {
  console.error(`\n  ${msg}\n`);
  process.exit(1);
}

if (!TOKEN) fail("A Cloudflare API token is needed (see the comment at the top of this file for the permissions).");
if (!ACCOUNT) fail("Set CF_ACCOUNT_ID or put the account id in wrangler.jsonc.");
if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(ALLOWED_DOMAIN)) fail(`Not a domain: ${ALLOWED_DOMAIN}`);

console.log(`
This sets up Cloudflare Access for ${DOMAIN} in account ${ACCOUNT}:
  - One-time PIN login, if it is not on yet
  - Policy "${POLICY_NAME}" allowing emails ending in @${ALLOWED_DOMAIN}
  - Login required for ${DOMAIN}
  - No login for ${BYPASS_PATHS.map((p) => DOMAIN + p).join(", ")} (Claude uses OAuth there)
`);
if (!DRY && !YES) {
  const go = await ask("Continue? (y/N) ");
  if (!/^y(es)?$/i.test(go)) fail("Stopped. Nothing was changed.");
}
rl?.close();

const base = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/access`;

async function cf<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (DRY && method !== "GET") {
    console.log(`  [dry run] ${method} ${path}`);
    return {} as T;
  }
  const res = await fetch(base + path, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json()) as { success: boolean; result: T; errors?: { message: string }[] };
  if (!json.success) fail(`${method} ${path} failed: ${json.errors?.map((e) => e.message).join("; ") ?? res.status}`);
  return json.result;
}

interface Idp {
  id: string;
  type: string;
  name: string;
}
interface Policy {
  id: string;
  name: string;
}
interface App {
  id: string;
  name: string;
  aud: string;
  domain: string;
}

const step = (s: string) => console.log(`\n> ${s}`);

// 1. Login method
step("One-time PIN login");
const idps = await cf<Idp[]>("GET", "/identity_providers");
let otp = idps.find((i) => i.type === "onetimepin");
if (otp) console.log("  exists");
else {
  otp = await cf<Idp>("POST", "/identity_providers", { name: "One-time PIN", type: "onetimepin", config: {} });
  console.log("  created");
}

// 2. Policies
step(`Allow policy "${POLICY_NAME}" for @${ALLOWED_DOMAIN}`);
const policies = await cf<Policy[]>("GET", "/policies");
const allowBody = { name: POLICY_NAME, decision: "allow", include: [{ email_domain: { domain: ALLOWED_DOMAIN } }], exclude: [], require: [] };
let allow = policies.find((p) => p.name === POLICY_NAME);
if (allow) {
  await cf("PUT", `/policies/${allow.id}`, allowBody);
  console.log("  updated");
} else {
  allow = await cf<Policy>("POST", "/policies", allowBody);
  console.log("  created");
}

step(`Bypass policy "${BYPASS_POLICY_NAME}"`);
const bypassBody = { name: BYPASS_POLICY_NAME, decision: "bypass", include: [{ everyone: {} }], exclude: [], require: [] };
let bypass = policies.find((p) => p.name === BYPASS_POLICY_NAME);
if (bypass) {
  await cf("PUT", `/policies/${bypass.id}`, bypassBody);
  console.log("  updated");
} else {
  bypass = await cf<Policy>("POST", "/policies", bypassBody);
  console.log("  created");
}

// 3 and 4. Apps
const apps = await cf<App[]>("GET", "/apps");
async function upsertApp(name: string, body: Record<string, unknown>): Promise<App> {
  const existing = apps.find((a) => a.name === name);
  if (existing) {
    const app = await cf<App>("PUT", `/apps/${existing.id}`, body);
    console.log("  updated");
    return DRY ? existing : app;
  }
  const app = await cf<App>("POST", "/apps", body);
  console.log("  created");
  return app;
}

step(`Access app for ${DOMAIN}`);
const app = await upsertApp(APP_NAME, {
  name: APP_NAME,
  type: "self_hosted",
  domain: DOMAIN,
  destinations: [{ type: "public", uri: DOMAIN }],
  session_duration: "730h",
  allowed_idps: otp?.id ? [otp.id] : [],
  auto_redirect_to_identity: true,
  app_launcher_visible: true,
  policies: [{ id: allow?.id, precedence: 1 }],
});

step(`Bypass app for ${BYPASS_PATHS.join(", ")}`);
await upsertApp(BYPASS_APP_NAME, {
  name: BYPASS_APP_NAME,
  type: "self_hosted",
  domain: `${DOMAIN}${BYPASS_PATHS[0]}`,
  destinations: BYPASS_PATHS.map((p) => ({ type: "public", uri: `${DOMAIN}${p}` })),
  session_duration: "24h",
  app_launcher_visible: false,
  policies: [{ id: bypass?.id, precedence: 1 }],
});

// 5. Values for wrangler.jsonc
const org = await cf<{ auth_domain: string }>("GET", "/organizations");
console.log(`
Done${DRY ? " (dry run, nothing changed)" : ""}. Put these into "vars" in wrangler.jsonc:

  "ACCESS_TEAM_DOMAIN": "${org?.auth_domain ?? "<team>.cloudflareaccess.com"}",
  "ACCESS_AUD": "${app?.aud ?? "<shown after a real run>"}",
`);
