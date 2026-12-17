import { OAuthProvider, type OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import { api } from "./api/routes";
import { handleAuthorize } from "./mcp/authorize";
import { mcpHandler } from "./mcp/server";
import { isDev } from "./auth/access";
import { pruneNotifications, runReminders } from "./cron";

export { Workspace } from "./realtime/workspace";

/** Everything that is not the MCP API: the REST API, the consent page and dev helpers. */
const defaultHandler: ExportedHandler<Env> = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) return api.fetch(request, env, ctx);
    if (url.pathname === "/authorize") return handleAuthorize(request, env as Env & { OAUTH_PROVIDER: OAuthHelpers });
    if (url.pathname.startsWith("/dev/") && isDev(env)) return devRoutes(request, env, url);
    return new Response("Not found", { status: 404 });
  },
};

async function devRoutes(request: Request, env: Env, url: URL): Promise<Response> {
  if (url.pathname === "/dev/login") {
    const email = url.searchParams.get("email") ?? "";
    return new Response(null, {
      status: 302,
      headers: { Location: url.searchParams.get("next") ?? "/", "Set-Cookie": `hq_dev_email=${encodeURIComponent(email)}; Path=/; SameSite=Lax` },
    });
  }
  if (url.pathname === "/dev/seed" && request.method === "POST") {
    const { seedDev } = await import("./dev/seed");
    return Response.json(await seedDev(env));
  }
  if (url.pathname === "/dev/reminders" && request.method === "POST") {
    return Response.json(await runReminders(env, new Date(), { force: true }));
  }
  return new Response("Not found", { status: 404 });
}

let provider: OAuthProvider<Env> | null = null;
function getProvider(env: Env) {
  provider ??= new OAuthProvider<Env>({
    apiRoute: "/mcp",
    apiHandler: { fetch: (request, env, ctx) => mcpHandler(request, env, ctx) },
    defaultHandler,
    authorizeEndpoint: "/authorize",
    tokenEndpoint: "/oauth/token",
    clientRegistrationEndpoint: "/oauth/register",
    resourceMetadata: { resource: env.MCP_RESOURCE, resource_name: "playbrief HQ" },
    accessTokenTTL: 3600,
    refreshTokenTTL: 90 * 86400,
    refreshTokenIdleTTL: 30 * 86400,
  });
  return provider;
}

export default {
  fetch(request, env, ctx) {
    return getProvider(env).fetch(request, env, ctx);
  },
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(
      (async () => {
        const res = await runReminders(env, new Date(controller.scheduledTime));
        console.log("reminders", JSON.stringify(res));
        if (new Date(controller.scheduledTime).getUTCHours() === 3) await pruneNotifications(env);
      })(),
    );
  },
} satisfies ExportedHandler<Env>;
