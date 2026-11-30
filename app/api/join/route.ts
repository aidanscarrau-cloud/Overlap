import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { serviceClient } from "@/lib/push-server";
import { allow, clientIp } from "@/lib/rate-limit";

// Join a club with an invite code. Tries are limited per person and per connection (update 49), so codes
// can't be guessed by trying thousands.
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth?.user) return NextResponse.json({ ok: false, error: "Sign in first." }, { status: 401 });
  let body: { code?: string; name?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Bad request." }, { status: 400 });
  }
  const code = String(body.code ?? "").trim().slice(0, 32);
  const name = String(body.name ?? "").trim().slice(0, 80);
  if (!code) return NextResponse.json({ ok: false, error: "Type the invite code from your club." });
  const ip = clientIp(request);
  const ok = await allow([
    { key: `join:user:${auth.user.id}`, max: 10, seconds: 3600 },
    { key: `join:ip:${ip}`, max: 30, seconds: 3600 },
  ]);
  if (!ok) return NextResponse.json({ ok: false, error: "Too many tries with invite codes. Please wait an hour, or ask your club for a new link." }, { status: 429 });

  const db = serviceClient();
  const args = { invite_code: code, your_name: name || null };
  let r = db ? await db.rpc("join_club_as", { p_user: auth.user.id, ...args }) : await supabase.rpc("join_club", args);
  // Before update 49 there's no join_club_as, and people join as themselves.
  if (r.error && /join_club_as/.test(r.error.message)) r = await supabase.rpc("join_club", args);
  if (r.error) return NextResponse.json({ ok: false, error: r.error.message.replace(/^.*?: /, "") });
  return NextResponse.json({ ok: true, club: r.data as string });
}
