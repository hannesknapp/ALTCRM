import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const get = (path: string, init?: RequestInit) => exports.default.fetch(new Request(`https://hq.test${path}`, init));

describe("HTTP surface", () => {
  it("asks for OAuth on /mcp and points to the resource metadata", async () => {
    const res = await get("/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate") ?? "").toContain("resource_metadata");
  });

  it("publishes OAuth metadata for claude.ai", async () => {
    // claude.ai follows the resource_metadata URL from the 401 (RFC 9728, path-suffixed).
    const challenge = (await get("/mcp", { method: "POST", body: "{}" })).headers.get("www-authenticate") ?? "";
    const url = /resource_metadata="([^"]+)"/.exec(challenge)?.[1] ?? "";
    expect(url).toContain("/.well-known/oauth-protected-resource");
    const prm = await get(new URL(url).pathname);
    expect(prm.status).toBe(200);
    expect(((await prm.json()) as { resource: string }).resource).toBe("https://hq.test/mcp");
    const as = await get("/.well-known/oauth-authorization-server");
    const meta = (await as.json()) as { registration_endpoint: string; code_challenge_methods_supported: string[] };
    expect(meta.registration_endpoint).toContain("/oauth/register");
    expect(meta.code_challenge_methods_supported).toContain("S256");
  });

  it("rejects the API without a Cloudflare Access token", async () => {
    const res = await get("/api/me");
    expect(res.status).toBe(401);
  });

  it("hides dev routes outside dev mode", async () => {
    const res = await get("/dev/seed", { method: "POST" });
    expect(res.status).toBe(404);
  });
});
