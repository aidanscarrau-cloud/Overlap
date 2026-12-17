// The deep test: like sweep.mjs, but on every page it also taps every safe button, tab and chip, opens every
// sheet and menu it can, and reports anything that goes wrong: errors, failed requests, text like "undefined" or
// "NaN", and anything wider than the screen. Buttons that change or send things (delete, send, save...) are skipped.
// Run after the e2e tests and people.mjs. ROLES=admin,parent to limit; WIDTH=1280 for a computer screen; DARK=1 for
// dark mode; ONLY=@,/home to limit pages; MATCH=<match id> PLAYER=<player id> to include the match day and player pages.
import { chromium } from "playwright";
import { readFileSync, mkdirSync } from "node:fs";

const S = JSON.parse(readFileSync(new URL("../../e2e/.state.json", import.meta.url), "utf8"));
const BASE = process.env.BASE || "http://localhost:3100";
const OUT = process.env.OUT || "/tmp/deep";
const WIDTH = Number(process.env.WIDTH || 390);
mkdirSync(OUT, { recursive: true });
const PW = "walk-Through-1";
const staff = ["/home", "/sessions", "/matches", "/squad", "/chat", "/roster", "/development", "/fitness", "/trials", "/insights", "/analysis", "/announcements", "/drills", "/club", "/notifications", "@matchday", "@player", "@devplayer"];
const family = ["/home", "/team", "/development", "/chat", "/club", "/notifications", "/fitness", "/roster", "@devplayer", "@player"];
const people = [
  ["admin", S.admin.email, S.admin.password, staff],
  ["coach", `coach-${S.run}@example.com`, PW, staff],
  ["parent", S.parent.email, S.parent.password, family],
  ["player", `player-${S.run}@example.com`, PW, family],
].filter(([r]) => !process.env.ROLES || process.env.ROLES.split(",").includes(r));

const UNSAFE = /delete|remove|archive|call(ed)? off|cancel|sign out|log ?out|turn off|leave|send|post\b|publish|announce|reset|revoke|disable|full time|start match|start second|kick|undo|decline|accept|transfer|owner|wet weather|import|upload|save|submit|invite|copy|share|download|print|remind|^yes|^no\b|can.t|i.ll do|join|pay|add |new |create|generate|analy[sz]e|run |make |mark |approve|reject|offer|confirm|clear|stop|end |restore|apply|update|set |done|finish|close match|reply|half.time|goal|scored|regenerate|ask|request|retry|notify|email|text |sms|connect|link|enable|switch|install|subscribe|unsubscribe|mute|block|report|rate|vote|pick|choose|select all|move|swap|drag|duplicate|repeat|import|export/i;
const BADTEXT = /\bundefined\b|\bNaN\b|\[object Object\]|Invalid Date|\bnull\b(?! *(and|or))/;

const results = [];
const b = await chromium.launch();
for (const [role, email, pw, pages] of people) {
  const ctx = await b.newContext({ viewport: { width: WIDTH, height: WIDTH < 600 ? 844 : 900 }, timezoneId: "Australia/Sydney", isMobile: WIDTH < 600, hasTouch: WIDTH < 600, colorScheme: process.env.DARK ? "dark" : "light" });
  await ctx.grantPermissions([]);
  const p = await ctx.newPage();
  let errs = [];
  p.on("pageerror", (e) => errs.push("JS: " + e.message.split("\n")[0].slice(0, 160)));
  p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errs.push("console: " + m.text().slice(0, 160)));
  p.on("response", (r) => {
    const u = new URL(r.url());
    if (r.status() >= 400 && !/favicon|\/_next\/webpack-hmr/.test(u.pathname)) errs.push(`HTTP ${r.status()} ${r.request().method()} ${u.pathname}${u.search.slice(0, 60)}`);
  });
  p.on("dialog", (d) => d.dismiss().catch(() => {}));
  await p.goto(BASE + "/login");
  await p.fill("#email", email);
  await p.fill("#password", pw);
  await p.locator("button.btn.primary[type=submit]").click();
  await p.waitForURL((u) => !/login/.test(u.pathname), { timeout: 60000 });
  await ctx.addCookies([{ name: "overlap-club", value: S.clubId, url: BASE }, { name: "overlap-team", value: S.u12Team, url: BASE }]);

  // Find the pages that need an id: a match day screen and a player.
  const dyn = {};
  if (process.env.MATCH) dyn["@matchday"] = `/matchday/${process.env.MATCH}`;
  if (process.env.PLAYER) {
    dyn["@player"] = `/players/${process.env.PLAYER}`;
    dyn["@devplayer"] = `/development/${process.env.PLAYER}`;
  }
  for (const [key, from, sel] of [["@matchday", "/home", 'a[href^="/matchday/"]'], ["@matchday", "/matches", 'a[href^="/matchday/"]'], ["@player", "/squad", 'a[href^="/players/"]'], ["@player", "/home", 'a[href^="/players/"]'], ["@devplayer", "/development", 'a[href^="/development/"]'], ["@devplayer", "/home", 'a[href^="/development/"]']]) {
    if (dyn[key] || !pages.includes(key)) continue;
    await p.goto(BASE + from);
    await p.waitForTimeout(1500);
    const h = await p.locator(sel).first().getAttribute("href", { timeout: 2000 }).catch(() => null);
    if (h) dyn[key] = h;
  }

  for (const entry of pages.filter((e) => !process.env.ONLY || process.env.ONLY.split(",").some((o) => e.startsWith(o)))) {
    const path = entry.startsWith("@") ? dyn[entry] : entry;
    if (!path) {
      results.push({ role, path: entry, problems: ["(no link found to this page: pass MATCH= / PLAYER=)"] });
      console.log(`${role.padEnd(7)} ${entry.padEnd(28)} skipped: no link found (pass MATCH= / PLAYER=)`);
      continue;
    }
    const problems = new Set();
    const check = async (where) => {
      await p.waitForTimeout(250);
      const info = await p.evaluate(([bad, W]) => {
        const wide = document.documentElement.scrollWidth > window.innerWidth + 1 || window.innerWidth > W + 1;
        const dlg = [...document.querySelectorAll('[role=dialog], .sheet, .overlay')].find((d) => d.getBoundingClientRect().width > 0);
        const dlgWide = dlg ? dlg.scrollWidth > dlg.clientWidth + 1 : false;
        const txt = document.body.innerText;
        const m = new RegExp(bad).exec(txt);
        return { wide, dlgWide, bad: m ? txt.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, " ") : null };
      }, [BADTEXT.source, WIDTH]);
      if (info.wide) problems.add(`wider than the screen ${where}`);
      if (info.dlgWide) problems.add(`sheet scrolls sideways ${where}`);
      if (info.bad) problems.add(`odd text ${where}: "${info.bad}"`);
      for (const e of errs) problems.add(`${e} ${where}`);
      errs = [];
    };
    errs = [];
    await p.goto(BASE + path);
    await p.waitForTimeout(2200);
    await check("on load");

    // Every safe button, tab and chip on the page.
    const sel = "main button:visible, main [role=tab]:visible, main summary:visible";
    const labels = await p.locator(sel).evaluateAll((els) => els.map((e) => (e.getAttribute("aria-label") || e.textContent || "").trim().replace(/\s+/g, " ").slice(0, 60)));
    let clicked = 0;
    const seen = new Set();
    for (let i = 0; i < labels.length && clicked < 30; i++) {
      const label = labels[i];
      if (!label || UNSAFE.test(label) || seen.has(label)) continue;
      seen.add(label);
      const el = p.locator(sel).nth(i);
      if (!(await el.isVisible().catch(() => false))) continue;
      const before = p.url();
      try {
        await el.click({ timeout: 3000 });
      } catch {
        continue;
      }
      clicked++;
      await p.waitForTimeout(700);
      await check(`after tapping "${label}"`);
      const dlg = p.locator('[role=dialog]:visible, .sheet:visible').first();
      if (await dlg.count()) {
        await p.screenshot({ path: `${OUT}/${role}-${path.replace(/\W+/g, "_")}-${clicked}.png` });
        await p.keyboard.press("Escape");
        await p.waitForTimeout(400);
        if (await p.locator('[role=dialog]:visible, .sheet:visible').count()) {
          const x = p.locator('[aria-label^="Close"]:visible, button:has-text("Close"):visible').first();
          if (await x.count()) await x.click().catch(() => {});
          await p.waitForTimeout(300);
          if (await p.locator('[role=dialog]:visible, .sheet:visible').count()) problems.add(`a sheet from "${label}" wouldn't close with Escape or Close`);
        }
      }
      if (p.url() !== before) {
        await p.goto(BASE + path);
        await p.waitForTimeout(1500);
        errs = [];
      }
    }
    results.push({ role, path, clicked, problems: [...problems] });
    console.log(`${role.padEnd(7)} ${path.padEnd(28)} ${clicked} taps  ${problems.size ? "PROBLEMS:\n   - " + [...problems].join("\n   - ") : "ok"}`);
  }
  await ctx.close();
}
await b.close();
const bad = results.filter((r) => r.problems.length).length;
console.log(`\n${results.length} pages, ${bad} with problems`);
process.exit(bad ? 1 : 0);
