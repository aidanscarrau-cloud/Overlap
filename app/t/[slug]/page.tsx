import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { TrialSignup, TrialFrame } from "@/components/trials/Public";
import type { PublicTrial } from "@/lib/trials";

async function load(slug: string) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("trial_public", { p_slug: slug.slice(0, 40) });
  return (data as PublicTrial | null) ?? null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const t = await load((await params).slug);
  if (!t) return { title: "Trials", robots: { index: false } };
  const title = `${t.title} · ${t.club.name}`;
  const description = `Sign up for ${t.club.name} trials${t.team ? ` (${t.team})` : ""}. It takes two minutes.`;
  return { title: { absolute: title }, description, robots: { index: false }, openGraph: { title, description, siteName: "Overlap", type: "website" }, twitter: { card: "summary_large_image", title, description } };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const trial = await load(slug);
  if (!trial)
    return (
      <TrialFrame club={null}>
        <div className="tp-card">
          <h1>Link not found</h1>
          <p>This trial sign-up link isn&apos;t valid. Please check it with the club.</p>
        </div>
      </TrialFrame>
    );
  return (
    <TrialFrame club={trial.club}>
      <TrialSignup slug={slug} trial={trial} />
    </TrialFrame>
  );
}
