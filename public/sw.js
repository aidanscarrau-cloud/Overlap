// Overlap service worker: shows push notifications, opens the right page when one is tapped, and keeps the
// app usable with no signal at the ground.
//
// Offline: pages always come from the network when there's signal (so people see the latest), and a copy of
// each page is kept on the phone. With no signal, the last copy is shown instead of a blank screen. The
// app's code files never change once published, so they're kept too. Signing out deletes every copy.

const PAGES = "overlap-pages-v1";
const STATIC = "overlap-static-v1";
const OFFLINE = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(STATIC).then((c) => c.add(OFFLINE)).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("overlap-") && ![PAGES, STATIC].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Pages that must never be kept or served from a copy.
const NEVER = /^\/(api|auth|login|join|t|reset-password|onboarding|reply)(\/|$)/;

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Signing out: forget every saved page on this phone first.
  if (req.method === "POST" && url.pathname === "/auth/signout") {
    event.respondWith(caches.delete(PAGES).then(() => fetch(req)));
    return;
  }
  if (req.method !== "GET") return;

  // Published code and fonts never change: use the saved copy when there is one.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/fonts/")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(STATIC).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // App pages: the network first; with no signal (or after 6 seconds), the last saved copy.
  if (req.mode === "navigate" && !NEVER.test(url.pathname)) {
    event.respondWith(fromNetworkElseCopy(req));
  }
});

async function fromNetworkElseCopy(req) {
  const cache = await caches.open(PAGES);
  try {
    const res = await Promise.race([fetch(req), new Promise((_, no) => setTimeout(() => no(new Error("slow")), 6000))]);
    const type = res.headers.get("content-type") || "";
    if (res.ok && !res.redirected && type.includes("text/html")) cache.put(req, res.clone());
    return res;
  } catch {
    const copy = (await cache.match(req)) || (await cache.match(req.url.split("?")[0], { ignoreSearch: true }));
    if (copy) return copy;
    return (await caches.match(OFFLINE)) || new Response("You're offline.", { headers: { "content-type": "text/plain" } });
  }
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Overlap", body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "Overlap";
  // "Is Leo coming?": Yes / No buttons right on the notification (where the phone supports them; on iPhone a
  // tap opens the app at the right place instead).
  const reply = data.reply && data.reply.token ? data.reply : null;
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      tag: data.tag,
      actions: reply ? (reply.week ? [{ action: "yes", title: "✓ Yes to all" }, { action: "open", title: "Choose" }] : [{ action: "yes", title: "✓ Yes" }, { action: "no", title: "✕ No" }]) : [],
      data: { url: data.url && data.url.startsWith("/") && data.url !== "/" ? data.url : "/home", reply },
    }),
  );
});

async function quickReply(reply, going, url) {
  try {
    const res = await fetch("/api/reply", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ t: reply.token, going }) });
    const j = await res.json();
    if (!j.ok) throw new Error(j.error || "failed");
    await self.registration.showNotification("Reply sent", { body: j.message, icon: "/icons/icon-192.png", badge: "/icons/badge-96.png", tag: "reply-done", data: { url } });
  } catch {
    // Couldn't send (no signal, or the link expired): open the app so they can reply there.
    await self.clients.openWindow(new URL(url, self.location.origin).href);
  }
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const d = event.notification.data || {};
  if ((event.action === "yes" || event.action === "no") && d.reply) {
    event.waitUntil(quickReply(d.reply, event.action === "yes", d.url || "/home"));
    return;
  }
  const url = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if (w.url.startsWith(self.location.origin) && "focus" in w) {
          w.navigate(url);
          return w.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
