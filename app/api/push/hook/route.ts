import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { sendPending, serviceClient } from "@/lib/push-server";

// Called by the database the moment notifications are created (update 62), so they go out straight away
// instead of waiting for someone's browser to ask. It carries a key only the database and this server know.
export async function POST(request: NextRequest) {
  const db = serviceClient();
  if (!db) return NextResponse.json({ error: "Not set up" }, { status: 500 });
  const given = request.headers.get("x-hook-token") ?? "";
  const { data: token } = await db.rpc("push_hook_token");
  const a = Buffer.from(given);
  const b = Buffer.from(typeof token === "string" ? token : "");
  if (!b.length || a.length !== b.length || !timingSafeEqual(a, b)) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  try {
    return NextResponse.json(await sendPending(request.nextUrl.origin));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
