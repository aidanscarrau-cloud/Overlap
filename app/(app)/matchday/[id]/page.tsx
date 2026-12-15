import type { Metadata } from "next";
import { MatchDay } from "@/components/app/matches/MatchDay";
export const metadata: Metadata = { title: "Match day" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <MatchDay id={(await params).id} />;
}
