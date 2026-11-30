"use client";

import { useEffect, useState } from "react";
import { useApp } from "./AppProvider";
import { flushRegister, pendingCount } from "@/lib/offline-queue";

/* Tells people when there's no signal (Overlap shows the last saved copy of each page), and sends register
 * ticks made offline as soon as the phone is back online. */
export function OfflineBanner() {
  const { supabase, refresh, toast } = useApp();
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);

  useEffect(() => {
    const update = () => {
      setOnline(navigator.onLine);
      setPending(pendingCount());
    };
    const back = async () => {
      update();
      if (!pendingCount()) return;
      const n = await flushRegister(supabase);
      setPending(pendingCount());
      if (n) {
        toast(`Back online: register sent (${n} ${n === 1 ? "player" : "players"})`);
        refresh();
      }
    };
    update();
    if (navigator.onLine && pendingCount()) back();
    window.addEventListener("online", back);
    window.addEventListener("offline", update);
    window.addEventListener("overlap-offline-queue", update);
    return () => {
      window.removeEventListener("online", back);
      window.removeEventListener("offline", update);
      window.removeEventListener("overlap-offline-queue", update);
    };
  }, [supabase, refresh, toast]);

  if (online && !pending) return null;
  return (
    <div className="offline-bar" role="status">
      {online
        ? `Sending ${pending} register ${pending === 1 ? "change" : "changes"}…`
        : `No signal. You're seeing the last saved copy${pending ? `, and ${pending} register ${pending === 1 ? "change is" : "changes are"} saved on this phone to send later` : ""}.`}
    </div>
  );
}
