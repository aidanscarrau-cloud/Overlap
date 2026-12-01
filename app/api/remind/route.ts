import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sendPending } from "@/lib/push-server";

// "Remind them": a coach nudges every family that hasn't replied to a session or match. The database checks
// it's this team's coach and limits each family to one nudge a day per event (update 52); then it's sent now.
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth?.user) return NextResponse.json({ ok: false, error: "Sign in first." }, { status: 401 });
  let body: { session?: string; match?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Bad request." }, { status: 400 });
  }
  const { data, error } = await supabase.rpc("remind_non_repliers", { p_session: body.session ?? null, p_match: body.match ?? null });
  if (error) return NextResponse.json({ ok: false, error: /remind_non_repliers/.test(error.message) ? "Run update 52 in Supabase first." : error.message.replace(/^.*?: /, "") });
  const n = (data as number) ?? 0;
  if (n) await sendPending(request.nextUrl.origin).catch(() => {});
  return NextResponse.json({ ok: true, reminded: n });
}
