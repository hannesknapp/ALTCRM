import { AuthorizationError, CimdFetchError, type ConsentDescription, type OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../db/schema";
import { identify, loadMember } from "../auth/access";
import type { Member } from "@shared/types";
import type { McpProps } from "./server";

/**
 * GET/POST /authorize: the consent screen claude.ai sends a member to when they add the connector.
 * The page sits behind Cloudflare Access, so the member is already signed in with their email code.
 */

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const LOGO = `<svg width="36" height="36" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="12" fill="#0b0c0a"/><path d="M9 16h12c8 0 13 5 13 13s-5 13-13 13h-5v8H9V16zm7 7v12h5c4 0 6-2 6-6s-2-6-6-6h-5z" fill="#f3f0e7"/><path d="M38 16h10c7 0 11 3 11 9 0 4-2 6-4 7 3 1 5 4 5 8 0 7-4 10-12 10H38V16zm7 7v6h3c3 0 4-1 4-3s-1-3-4-3h-3zm0 13v7h3c3 0 5-1 5-3s-2-4-5-4h-3z" fill="#d5ff45"/></svg>`;

function page(title: string, body: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)} | playbrief HQ</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0c0d0a;color:#f2efe6;font:15px/1.5 Inter,ui-sans-serif,system-ui,-apple-system,sans-serif;padding:24px}
.card{width:100%;max-width:440px;background:#131411;border:1px solid #25261f;border-radius:16px;padding:32px}
h1{font-size:22px;line-height:1.25;font-weight:600;letter-spacing:-.02em;margin:20px 0 8px}h1 .dot{color:#d5ff45}
p{margin:0 0 12px;color:#b9b7ad}.muted{color:#8a8a80;font-size:13px}strong{color:#f2efe6;font-weight:600}
ul{margin:16px 0;padding:0;list-style:none;border-top:1px solid #25261f}li{padding:10px 0;border-bottom:1px solid #25261f;font-size:14px;color:#cfccc2;display:flex;gap:10px}
li span{color:#d5ff45}.warn{background:#2a1d0b;border:1px solid #5c3d0c;color:#f2c14e;border-radius:10px;padding:10px 12px;font-size:13px;margin:12px 0}
.row{display:flex;gap:10px;margin-top:20px}button{flex:1;font:inherit;font-weight:600;border-radius:10px;padding:11px 14px;cursor:pointer;border:1px solid #2f302a;background:#1a1b17;color:#f2efe6}
button.primary{background:#d5ff45;border-color:#d5ff45;color:#0c0d0a}button:focus-visible{outline:2px solid #d5ff45;outline-offset:2px}
</style></head><body><main class="card">${LOGO}${body}</main></body></html>`;
}

function consentPage(d: ConsentDescription, handle: string, member: Member) {
  const who = d.clientDomain
    ? `Published by <strong>${esc(d.clientDomain)}</strong>.`
    : `This app registered itself, so its name is not verified.`;
  return page(
    "Connect Claude",
    `<h1>Connect ${esc(d.clientName)} to playbrief HQ<span class="dot">.</span></h1>
<p>Signed in as <strong>${esc(member.name)}</strong> (${esc(member.email)}). ${who}</p>
<p class="muted">Access goes to <strong>${esc(d.redirectHost)}</strong>.</p>
${d.redirectIsLoopback ? `<div class="warn">This sends access to an app on your computer. Continue only if you just started connecting from it.</div>` : ""}
<ul>
<li><span>→</span>Read and change tasks, deals, clients, projects and content, with your permissions</li>
<li><span>→</span>Every change shows up as Claude on the AI activity page and can be undone</li>
<li><span>→</span>No hard deletes: Claude can only archive</li>
</ul>
<form method="post" action="/authorize">
<input type="hidden" name="handle" value="${esc(handle)}">
<div class="row"><button type="submit" name="decision" value="deny">Cancel</button><button class="primary" type="submit" name="decision" value="approve">Allow</button></div>
</form>`,
  );
}

function errorPage(message: string, status = 400) {
  return new Response(page("Could not connect", `<h1>Could not connect<span class="dot">.</span></h1><p>${esc(message)}</p><p class="muted">Start again from Settings → Connect Claude in playbrief HQ.</p>`), {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

async function currentMember(req: Request, env: Env) {
  const who = await identify(req, env);
  if (!who) return { error: "You are not signed in. Open playbrief HQ first and sign in with your email code." };
  const member = await loadMember(env, drizzle(env.DB, { schema }), who.email);
  if (!member) return { error: `${who.email} is not a member of playbrief HQ.` };
  return { member };
}

export async function handleAuthorize(req: Request, env: Env & { OAUTH_PROVIDER: OAuthHelpers }): Promise<Response> {
  const oauth = env.OAUTH_PROVIDER;
  const who = await currentMember(req, env);
  try {
    if (req.method === "GET") {
      const authRequest = await oauth.parseAuthRequest(req);
      const details = await oauth.describeConsent(authRequest);
      if (!who.member) return errorPage(who.error!, 403);
      const consent = await oauth.beginConsent(authRequest);
      consent.headers.set("Content-Type", "text/html; charset=utf-8");
      return new Response(consentPage(details, consent.handle, who.member), { headers: consent.headers });
    }
    if (req.method === "POST") {
      if (!who.member) return errorPage(who.error!, 403);
      const form = await req.formData();
      const handle = String(form.get("handle") ?? "");
      if (form.get("decision") !== "approve") {
        const denied = await oauth.denyConsent(req, handle);
        return new Response(null, { status: 302, headers: denied.headers });
      }
      const approved = await oauth.approveConsent(req, handle);
      const props: McpProps = { memberId: who.member.id, email: who.member.email };
      const { redirectTo } = await oauth.completeAuthorization({
        request: approved.request,
        userId: who.member.id,
        metadata: { memberName: who.member.name, connectedAt: new Date().toISOString() },
        scope: approved.request.scope,
        props,
      });
      approved.headers.set("Location", redirectTo);
      return new Response(null, { status: 302, headers: approved.headers });
    }
    return new Response("Method not allowed", { status: 405 });
  } catch (error) {
    if (error instanceof AuthorizationError && error.redirectTo) return Response.redirect(error.redirectTo, 302);
    if (error instanceof AuthorizationError) return errorPage(error.description);
    if (error instanceof CimdFetchError) return errorPage("This app could not be verified.");
    throw error;
  }
}
