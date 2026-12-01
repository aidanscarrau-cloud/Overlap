import "server-only";
import crypto from "node:crypto";

/* Signed one-tap reply links ("Is Leo coming? Yes / No") in notifications and emails. Each link is for one
 * person, one child and one session or match, can't be changed without breaking the signature, and expires
 * after two weeks. The reply itself still goes through the app's own rules (reply_as, update 52). */

/** One event: k (session or match), e (event), p (player). A whole week ("Yes to all"): w (its Monday). */
export type ReplyLink = { u: string; k?: "s" | "m"; e?: string; p?: string; w?: string; n: string; x: number };

function secret() {
  const s = process.env.REPLY_LINK_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!s) throw new Error("No secret for reply links");
  return crypto.createHash("sha256").update("overlap-reply-links:" + s).digest();
}
const b64 = (b: Buffer) => b.toString("base64url");

export function replyToken(o: { user: string; kind: "session" | "match"; event: string; player: string; name: string }) {
  const body: ReplyLink = { u: o.user, k: o.kind === "match" ? "m" : "s", e: o.event, p: o.player, n: o.name.slice(0, 40), x: Math.floor(Date.now() / 1000) + 14 * 86400 };
  const data = b64(Buffer.from(JSON.stringify(body)));
  const sig = b64(crypto.createHmac("sha256", secret()).update(data).digest().subarray(0, 18));
  return `${data}.${sig}`;
}

function sign(body: ReplyLink) {
  const data = b64(Buffer.from(JSON.stringify(body)));
  return `${data}.${b64(crypto.createHmac("sha256", secret()).update(data).digest().subarray(0, 18))}`;
}

/** "Yes to all" for a family's week, starting on the given Monday (YYYY-MM-DD). */
export function weekToken(o: { user: string; monday: string; name: string }) {
  return sign({ u: o.user, w: o.monday, n: o.name.slice(0, 40), x: Math.floor(Date.now() / 1000) + 8 * 86400 });
}

export function readReplyToken(token: string): ReplyLink | null {
  if (typeof token !== "string" || token.length > 600) return null;
  const [data, sig] = token.split(".");
  if (!data || !sig) return null;
  const want = b64(crypto.createHmac("sha256", secret()).update(data).digest().subarray(0, 18));
  const a = Buffer.from(sig);
  const b = Buffer.from(want);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const body = JSON.parse(Buffer.from(data, "base64url").toString()) as ReplyLink;
    if (!body.x || body.x < Date.now() / 1000) return null;
    return body;
  } catch {
    return null;
  }
}
