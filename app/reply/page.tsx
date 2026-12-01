import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/AuthShell";
import { QuickReply } from "@/components/auth/QuickReply";

export const metadata: Metadata = { title: "Reply", robots: { index: false } };

// Where the Yes / No buttons in emails go. The reply is sent by the page itself (not by opening the link),
// so email security scanners that "click" links can't reply on someone's behalf.
export default async function ReplyPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  return (
    <AuthShell>
      <QuickReply token={sp.t ?? ""} going={sp.a === "yes"} />
    </AuthShell>
  );
}
