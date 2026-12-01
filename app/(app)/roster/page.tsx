import type { Metadata } from "next";
import { Roster } from "@/components/app/roster/Roster";
export const metadata: Metadata = { title: "Volunteers" };
export default function Page() {
  return <Roster />;
}
