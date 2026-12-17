// Opens every main page as each role (admin, coach, parent, player) on a phone screen, like a person would, and
// reports any page that errors or redraws itself (a "hydration mismatch": the server and the phone disagreed).
// Run after the e2e tests and people.mjs, against the app on BASE (default http://localhost:3100).
import { chromium } from "playwright";
import { readFileSync } from "node:fs";

const S = JSON.parse(readFileSync(new URL("../../e2e/.state.json", import.meta.url), "utf8"));
const BASE = process.env.BASE || "http://localhost:3100";
const PW = "walk-Through-1";
const staffPages = ["/home", "/sessions", "/matches", "/squad", "/chat", "/roster", "/development", "/fitness", "/trials", "/insights", "/analysis", "/announcements", "/drills", "/club", "/notifications"];
const familyPages = ["/home", "/team", "/development", "/chat", "/club", "/notifications", "/fitness", "/roster"];
const people = [
  ["admin", S.admin.email, S.admin.password, staffPages],
  ["coach", `coach-${S.run}@example.com`, PW, staffPages],
  ["parent", S.parent.email, S.parent.password, familyPages],
  ["player", `player-${S.run}@example.com`, PW, familyPages],
];
await (async () => {
  const b = await chromium.launch();
  let bad = 0;
  for (const [role, email, pw, pages] of people) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "Australia/Sydney", isMobile: true, hasTouch: true });
    const p = await ctx.newPage();
    let errs = [];
    p.on("pageerror", (e) => errs.push(e.message.split("\n")[0].slice(0, 100)));
    await p.goto(BASE + "/login"); await p.fill("#email", email); await p.fill("#password", pw);
    await p.locator("button.btn.primary[type=submit]").click();
    await p.waitForURL((u) => !/login/.test(u.pathname), { timeout: 60000 });
    await ctx.addCookies([{ name: "overlap-club", value: S.clubId, url: BASE }, { name: "overlap-team", value: S.u12Team, url: BASE }]);
    for (const pg of pages) {
      errs = [];
      const res = await p.goto(BASE + pg);
      await p.waitForTimeout(2000);
      // On a phone the browser widens the page to fit anything too wide, so compare with the real screen width too.
      const wide = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1 || window.innerWidth > 391);
      const problems = [...errs, ...(res && res.status() >= 400 ? [`HTTP ${res.status()}`] : []), ...(wide ? ["wider than the phone screen"] : [])];
      if (problems.length) bad++;
      console.log(`${role.padEnd(7)} ${pg.padEnd(15)} ${problems.length ? "PROBLEM: " + problems.join(" | ") : "ok"}`);
    }
    await ctx.close();
  }
  await b.close();
  process.exit(bad ? 1 : 0);
})();
