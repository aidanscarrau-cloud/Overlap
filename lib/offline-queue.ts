import type { SupabaseClient } from "@supabase/supabase-js";

/* Register (attendance) ticks made with no signal at the ground. They're kept on this phone and sent as soon
 * as it's back online. Stored per session as player -> here (true) / not here (false); the latest tick wins. */

const KEY = "overlap-offline-register";
type Queue = Record<string, Record<string, boolean>>;

function read(): Queue {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}") as Queue;
  } catch {
    return {};
  }
}
function write(q: Queue) {
  try {
    if (Object.keys(q).length) localStorage.setItem(KEY, JSON.stringify(q));
    else localStorage.removeItem(KEY);
  } catch {}
  window.dispatchEvent(new Event("overlap-offline-queue"));
}

/** How many players' register ticks are waiting to be sent. */
export function pendingCount() {
  return Object.values(read()).reduce((n, s) => n + Object.keys(s).length, 0);
}

/** Pending ticks for one session (to show them in the register while offline). */
export function pendingFor(sessionId: string): Record<string, boolean> {
  return read()[sessionId] ?? {};
}

export function queueRegister(sessionId: string, add: string[], remove: string[]) {
  const q = read();
  const s = (q[sessionId] ??= {});
  for (const p of add) s[p] = true;
  for (const p of remove) s[p] = false;
  write(q);
}

/** Is this error just "no signal"? */
export function isOffline(e?: unknown) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  const m = e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : String(e ?? "");
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed/i.test(m);
}

/** Send everything waiting. Returns how many players' ticks were sent. Anything that fails stays queued. */
export async function flushRegister(supabase: SupabaseClient): Promise<number> {
  const q = read();
  let sent = 0;
  for (const [sid, players] of Object.entries(q)) {
    const here = Object.keys(players).filter((p) => players[p]);
    const gone = Object.keys(players).filter((p) => !players[p]);
    try {
      if (here.length) {
        const { error } = await supabase.from("attendance").upsert(here.map((player_id) => ({ session_id: sid, player_id })), { onConflict: "session_id,player_id", ignoreDuplicates: true });
        if (error) throw error;
      }
      if (gone.length) {
        const { error } = await supabase.from("attendance").delete().eq("session_id", sid).in("player_id", gone);
        if (error) throw error;
      }
      sent += here.length + gone.length;
      delete q[sid];
    } catch (e) {
      if (isOffline(e)) break; // still no signal: try again later
      delete q[sid]; // e.g. the session was deleted: don't retry forever
    }
  }
  write(q);
  return sent;
}

export function clearRegisterQueue() {
  write({});
}
