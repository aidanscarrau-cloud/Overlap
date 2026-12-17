import type { Metadata } from "next";
import { TeamList } from "@/components/app/views/TeamList";
export const metadata: Metadata = { title: "Team" };
export default function Page() {
  return <TeamList />;
}
