import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { momentCard } from "@/app/og-card";

/* The picture for one moment of pride. Only someone who can see the moment (the player's family or their
 * coaches) gets it: the database's rules decide. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const supabase = await createClient();
  const { data: m } = await supabase.from("moments").select("headline,detail,kind,club_id").eq("id", id).maybeSingle();
  if (!m) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { data: c } = await supabase.from("clubs").select("name,logo_url,brand_primary,brand_accent").eq("id", m.club_id).maybeSingle();
  return momentCard({ headline: m.headline, detail: m.detail, kind: m.kind, club: c?.name ?? "", logo: c?.logo_url, primary: c?.brand_primary, accent: c?.brand_accent });
}
