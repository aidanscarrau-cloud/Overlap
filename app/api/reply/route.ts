import { NextResponse, type NextRequest } from "next/server";
import { serviceClient } from "@/lib/push-server";
import { readReplyToken } from "@/lib/reply-links";
import { allow, clientIp } from "@/lib/rate-limit";

// One-tap replies from a notification's Yes/No buttons or an email link. No sign-in needed: the signed link
// says who, which child and which session or match.
export async function POST(request: NextRequest) {
  let body: { t?: string; going?: boolean };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Bad request." }, { status: 400 });
  }
  const link = readReplyToken(String(body.t ?? ""));
  if (!link) return NextResponse.json({ ok: false, error: "This link isn't valid any more. Open Overlap to reply." }, { status: 400 });
  if (!(await allow([{ key: `reply:ip:${clientIp(request)}`, max: 60, seconds: 3600 }]))) return NextResponse.json({ ok: false, error: "Too many replies. Try again soon." }, { status: 429 });
  const db = serviceClient();
  if (!db) return NextResponse.json({ ok: false, error: "Not set up." }, { status: 500 });
  // "Yes to all" for the week: answers everything not answered yet, never changes an answer already given.
  if (link.w) {
    const { data, error } = await db.rpc("reply_week_as", { p_user: link.u, p_monday: link.w });
    if (error) return NextResponse.json({ ok: false, error: error.message.replace(/^.*?: /, "") || "Couldn't save. Open Overlap to reply." });
    const n = (data as number) ?? 0;
    return NextResponse.json({ ok: true, week: true, message: n ? `Done: ${n === 1 ? "1 session" : `all ${n}`} set to Yes. See you there!` : "You'd already answered everything this week. You're all set." });
  }
  if (!link.e || !link.p) return NextResponse.json({ ok: false, error: "This link isn't valid any more. Open Overlap to reply." }, { status: 400 });
  const going = body.going === true;
  const { error } = await db.rpc("reply_as", { p_user: link.u, p_kind: link.k === "m" ? "match" : "session", p_event: link.e, p_player: link.p, p_going: going });
  if (error) return NextResponse.json({ ok: false, error: error.message.replace(/^.*?: /, "") || "Couldn't save your reply. Open Overlap to reply." });
  const who = link.n || "you";
  const message =
    link.k === "m"
      ? going
        ? `Thanks, ${who} is down as available.`
        : `Thanks, the coach knows ${who} can't play.`
      : going
        ? `Thanks, ${who} is down as coming.`
        : `Thanks, the coach knows ${who} can't make it.`;
  return NextResponse.json({ ok: true, message });
}
