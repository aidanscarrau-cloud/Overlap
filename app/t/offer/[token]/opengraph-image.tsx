import { createClient } from "@/lib/supabase/server";
import { ogCard, ogSize } from "../../../og-card";

export const size = ogSize;
export const contentType = "image/png";
export const alt = "Your trial result";

// Deliberately says nothing about the result or the child: only who it's from.
export default async function Image({ params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token;
  const supabase = await createClient();
  const { data } = /^[0-9a-f-]{36}$/i.test(token) ? await supabase.rpc("trial_offer_public", { p_token: token }) : { data: null };
  const c = (data as { club?: { name: string; logo?: string | null; primary?: string | null; accent?: string | null } } | null)?.club;
  return ogCard({ kicker: "Trial result", club: c?.name, logo: c?.logo, primary: c?.primary, accent: c?.accent, title: "Your trial result is here", sub: "Open to see it and reply.", action: "Open" });
}
