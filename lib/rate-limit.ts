import "server-only";
import type { NextRequest } from "next/server";
import { serviceClient } from "./push-server";

/* Limits against spam and guessing (update 49). Each try is counted in the database on its own, before the
 * real work, so failed tries count too and the limit holds across every server. */

export function clientIp(request: NextRequest) {
  return request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

/** True if allowed. Every rule must pass; each is counted even if an earlier one fails. */
export async function allow(rules: { key: string; max: number; seconds: number }[]): Promise<boolean> {
  const db = serviceClient();
  if (!db) return true; // not set up (local development)
  const results = await Promise.all(rules.map((r) => db.rpc("rate_limit_hit", { p_key: r.key, p_max: r.max, p_seconds: r.seconds })));
  // Before update 49 there's no limiter: let people through rather than lock everyone out.
  if (results.some((r) => r.error && /rate_limit_hit/.test(r.error.message))) return true;
  return results.every((r) => r.data !== false);
}

/** Cloudflare Turnstile ("are you human?") check, when TURNSTILE_SECRET_KEY is set; otherwise passes. */
export async function humanCheck(token: unknown, ip: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (typeof token !== "string" || !token) return false;
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(8000),
    });
    return !!((await res.json()) as { success?: boolean }).success;
  } catch {
    return false;
  }
}
