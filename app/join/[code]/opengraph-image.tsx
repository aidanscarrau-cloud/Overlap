import { createClient } from "@/lib/supabase/server";
import { ogCard, ogSize } from "../../og-card";

export const size = ogSize;
export const contentType = "image/png";
export const alt = "Invitation to join your club on Overlap";

export default async function Image({ params }: { params: Promise<{ code: string }> }) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("invite_preview", { p_code: (await params).code });
  const p = data as { club: string; logo: string | null; primary: string | null; accent: string | null; team: string | null } | null;
  if (!p) return ogCard({ kicker: "Invitation", title: "Join your club on Overlap", sub: "Reply to training, see the schedule and chat with the team.", action: "Tap to join" });
  return ogCard({ kicker: "You're invited", club: p.club, logo: p.logo, primary: p.primary, accent: p.accent, title: p.team ? `Join ${p.team}` : `Join ${p.club}`, sub: "Reply to training in one tap, see the schedule and chat with the team. Free, any phone.", action: "Tap to join" });
}
