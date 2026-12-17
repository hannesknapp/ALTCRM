import { createRemoteJWKSet, jwtVerify } from "jose";
import { eq } from "drizzle-orm";
import { members } from "../db/schema";
import type { Member } from "@shared/types";
import type { DB } from "../services/core";
import { bootstrapOwner } from "../services/members";

const jwksByDomain = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

export function readCookie(req: Request, name: string): string | null {
  const header = req.headers.get("Cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

export const isDev = (env: Env) => env.DEV_MODE === "true";

/**
 * Who is calling. In production Cloudflare Access sits in front of the Worker and signs every
 * request with a JWT; we verify it against the team's public keys and the application AUD.
 * In local development (DEV_MODE=true) the email comes from a cookie the dev switcher sets.
 */
export async function identify(req: Request, env: Env): Promise<{ email: string } | null> {
  if (isDev(env)) {
    const email = readCookie(req, "hq_dev_email") || env.OWNER_EMAIL || "hannes@play-brief.com";
    return { email: email.toLowerCase() };
  }
  const domain = String(env.ACCESS_TEAM_DOMAIN || "").replace(/^https?:\/\//, "").replace(/\/$/, "");
  if (!domain || !env.ACCESS_AUD) return null;
  const token = req.headers.get("Cf-Access-Jwt-Assertion") || readCookie(req, "CF_Authorization");
  if (!token) return null;
  let jwks = jwksByDomain.get(domain);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`https://${domain}/cdn-cgi/access/certs`));
    jwksByDomain.set(domain, jwks);
  }
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer: `https://${domain}`, audience: env.ACCESS_AUD });
    const email = typeof payload.email === "string" ? payload.email : null;
    return email ? { email: email.toLowerCase() } : null;
  } catch (err) {
    console.warn("Access JWT rejected", (err as Error).message);
    return null;
  }
}

/** The active member for an email, creating the owner on the very first login. */
export async function loadMember(env: Env, db: DB, email: string): Promise<Member | null> {
  const row = (await db.select().from(members).where(eq(members.email, email)).limit(1))[0] as Member | undefined;
  if (row) return row.archivedAt ? null : row;
  return bootstrapOwner(env, db, email);
}
