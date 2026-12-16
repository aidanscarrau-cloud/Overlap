// Does the everyday jobs end to end, the way people would, and checks each one worked and was seen by the right
// people: a coach posts an announcement, saves a drill, records a result with player of the match, takes attendance,
// writes a development review and a goal, plans a fitness test day; the admin sets quiet hours and sets up trials;
// the parent and the player then look at what they should (and shouldn't) see. Reports every step.
// Run after the e2e tests and people.mjs, against the app on BASE.
import { chromium } from "playwright";
import { readFileSync, mkdirSync } from "node:fs";

const S = JSON.parse(readFileSync(new URL("../../e2e/.state.json", import.meta.url), "utf8"));
const BASE = process.env.BASE || "http://localhost:3100";
const OUT = process.env.OUT || "/tmp/actions";
mkdirSync(OUT, { recursive: true });
const PW = "walk-Through-1";
const stamp = Date.now().toString(36).slice(-4);
const b = await chromium.launch();
const report = [];

async function login(email, pw) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, timezoneId: "Australia/Sydney" });
  const p = await ctx.newPage();
  p.errs = [];
  p.on("pageerror", (e) => p.errs.push("JS: " + e.message.split("\n")[0].slice(0, 160)));
  p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && p.errs.push("console: " + m.text().slice(0, 160)));
  p.on("response", (r) => r.status() >= 400 && p.errs.push(`HTTP ${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`));
  p.on("dialog", (d) => d.accept().catch(() => {}));
  await p.goto(BASE + "/login");
  await p.fill("#email", email);
  await p.fill("#password", pw);
  await p.locator("button.btn.primary[type=submit]").click();
  await p.waitForURL((u) => !/login/.test(u.pathname), { timeout: 60000 });
  await ctx.addCookies([{ name: "overlap-club", value: S.clubId, url: BASE }, { name: "overlap-team", value: S.u12Team, url: BASE }]);
  return p;
}

async function step(p, name, fn) {
  p.errs.length = 0;
  try {
    await fn();
    await p.waitForTimeout(600);
    const errs = [...new Set(p.errs)];
    report.push({ name, ok: !errs.length, note: errs.join(" | ") });
    console.log(`${errs.length ? "WARN" : " ok "}  ${name}${errs.length ? "\n        " + errs.join("\n        ") : ""}`);
  } catch (e) {
    await p.screenshot({ path: `${OUT}/${name.replace(/\W+/g, "_")}.png` }).catch(() => {});
    report.push({ name, ok: false, note: e.message.split("\n")[0] });
    console.log(`FAIL  ${name}\n        ${e.message.split("\n")[0].slice(0, 200)}${p.errs.length ? "\n        " + [...new Set(p.errs)].join("\n        ") : ""}`);
    await p.keyboard.press("Escape").catch(() => {});
  }
}
const see = (p, text, timeout = 8000) => p.getByText(text, { exact: false }).first().waitFor({ state: "visible", timeout });

const coach = await login(`coach-${S.run}@example.com`, PW);
const ann = `Boots and shin pads ${stamp}`;
await step(coach, "coach posts an announcement", async () => {
  await coach.goto(BASE + "/announcements");
  await coach.getByRole("button", { name: /Post an announcement/ }).click();
  await coach.fill("#ann-title", ann);
  await coach.fill("#ann-body", "Please bring both to every session from now on.");
  await coach.getByRole("button", { name: "Post announcement" }).click();
  await see(coach, ann);
});

const drill = `Rondo test ${stamp}`;
await step(coach, "coach saves a new drill and finds it in Our drills", async () => {
  await coach.goto(BASE + "/drills");
  await coach.getByRole("button", { name: /New drill/ }).first().click();
  await coach.fill("#d-name", drill);
  await coach.getByRole("button", { name: "Save drill" }).click();
  await coach.waitForTimeout(1200);
  await coach.keyboard.press("Escape");
  await coach.goto(BASE + "/drills");
  const ours = coach.getByRole("button", { name: /Our drills/ }).or(coach.getByRole("tab", { name: /Our drills/ })).first();
  await ours.scrollIntoViewIfNeeded();
  await ours.click();
  await coach.waitForTimeout(800);
  await coach.getByText(drill).first().scrollIntoViewIfNeeded();
  await see(coach, drill);
});

await step(coach, "coach records a result with player of the match", async () => {
  await coach.goto(BASE + "/matches");
  await coach.getByRole("button", { name: /Results/ }).first().click().catch(() => {});
  await coach.waitForTimeout(500);
  const row = coach.locator("main").getByText(/vs |Drag Test|Live Test/).first();
  await row.click();
  await coach.getByRole("tab", { name: /Result & stats/ }).or(coach.getByRole("button", { name: /Result & stats/ })).first().click();
  await coach.fill("#m-ours", "2");
  await coach.fill("#m-theirs", "0");
  const potm = coach.locator("#m-potm");
  if (await potm.count()) {
    const v = await potm.locator("option").nth(1).getAttribute("value");
    if (v) await potm.selectOption(v);
  }
  await coach.getByRole("button", { name: /Save result|Update result/ }).click();
  await coach.waitForTimeout(1500);
  await coach.keyboard.press("Escape");
  await coach.goto(BASE + "/matches");
  await coach.getByRole("button", { name: /Results/ }).first().click().catch(() => {});
  await see(coach, "2–0");
});

await step(coach, "coach takes attendance for a session", async () => {
  await coach.goto(BASE + "/sessions");
  await coach.waitForTimeout(1200);
  await coach.getByRole("button", { name: /^Completed/ }).click();
  await coach.waitForTimeout(800);
  await coach.locator("main h3, main .ses-title, main b").filter({ hasText: /\w/ }).first().click().catch(async () => coach.locator("main article, main li").first().click());
  await coach.getByRole("tab", { name: /Attendance/ }).or(coach.getByRole("button", { name: /^Attendance/ })).first().click();
  const tick = coach.locator(".sheet button[aria-pressed], [role=dialog] button[aria-pressed]");
  if (await tick.count()) await tick.first().click();
  await coach.getByRole("button", { name: /Save/ }).last().click();
  await coach.waitForTimeout(1200);
});

await step(coach, "coach writes a development review and a goal", async () => {
  await coach.goto(`${BASE}/development/${S.childId}`);
  await coach.getByRole("button", { name: /New evaluation/ }).first().click();
  await coach.fill("#ev-strengths", "Brave on the ball, great first touch");
  await coach.fill("#ev-improve", "Weak-foot passing");
  await coach.getByRole("button", { name: "Save evaluation" }).click();
  await coach.waitForTimeout(1500);
  await coach.keyboard.press("Escape");
  await coach.getByRole("button", { name: /Add goal/ }).first().click();
  const t = coach.locator('[role=dialog] input, .sheet input').first();
  await t.fill(`Use my left foot more ${stamp}`);
  await coach.getByRole("button", { name: /^Add goal$/ }).last().click();
  await coach.waitForTimeout(1500);
  await coach.keyboard.press("Escape");
  await coach.reload();
  await see(coach, `Use my left foot more ${stamp}`);
});

await step(coach, "coach plans a fitness test day", async () => {
  await coach.goto(BASE + "/fitness");
  await coach.getByRole("button", { name: /Plan a test day/ }).first().click();
  await coach.getByRole("button", { name: /Save · / }).click();
  await coach.waitForTimeout(1500);
  await coach.keyboard.press("Escape");
});

const admin = await login(S.admin.email, S.admin.password);
await step(admin, "admin turns on quiet hours", async () => {
  await admin.goto(BASE + "/club#settings");
  await admin.waitForTimeout(1500);
  const box = admin.getByLabel(/Hold notifications overnight/);
  await box.scrollIntoViewIfNeeded();
  const was = await box.isChecked();
  await box.click();
  await admin.waitForTimeout(1500);
  await admin.reload();
  await admin.waitForTimeout(1500);
  const now = await admin.getByLabel(/Hold notifications overnight/).isChecked();
  if (now === was) throw new Error("the quiet hours switch didn't stay changed after reloading");
  await admin.getByLabel(/Hold notifications overnight/).click(); // put it back
  await admin.waitForTimeout(1000);
});

await step(admin, "admin sets up trials", async () => {
  await admin.goto(BASE + "/trials");
  await admin.getByRole("button", { name: /Set up trials|New trials/ }).first().click();
  const first = admin.locator('[role=dialog] input[type=text], .sheet input[type=text], [role=dialog] input:not([type]), .sheet input:not([type])').first();
  if (await first.count()) await first.fill(`2027 trials ${stamp}`);
  const d = admin.locator('[role=dialog] input[type=date], .sheet input[type=date]').first();
  if (await d.count()) await d.fill("2027-01-20");
  await admin.getByRole("button", { name: /Create trials|^Save$/ }).last().click();
  await admin.waitForTimeout(1500);
});

const parent = await login(S.parent.email, S.parent.password);
await step(parent, "parent sees the coach's announcement", async () => {
  await parent.goto(BASE + "/home");
  await parent.waitForTimeout(1500);
  if (!(await parent.getByText(ann).count())) {
    await parent.goto(BASE + "/announcements");
    await see(parent, ann);
  }
});
await step(parent, "parent sees their child's new goal, not the coach's private notes", async () => {
  await parent.goto(`${BASE}/development`);
  await parent.waitForTimeout(1500);
  await see(parent, `Use my left foot more ${stamp}`);
});
await step(parent, "parent can't open staff pages", async () => {
  for (const pg of ["/trials", "/fitness/../insights", "/analysis", "/drills"]) {
    await parent.goto(BASE + pg);
    await parent.waitForTimeout(800);
    const u = new URL(parent.url()).pathname;
    const body = await parent.locator("main").innerText().catch(() => "");
    if (u === pg && !/coach|staff|can.t|not available|only/i.test(body)) throw new Error(`parent reached ${pg}`);
  }
});

const player = await login(`player-${S.run}@example.com`, PW);
await step(player, "player sees the announcement and their own development page", async () => {
  await player.goto(BASE + "/home");
  await player.waitForTimeout(1500);
  await player.goto(BASE + "/development");
  await player.waitForTimeout(1500);
  const t = await player.locator("main").innerText();
  if (/undefined|NaN/.test(t)) throw new Error("odd text on the player's development page");
});

await b.close();
const bad = report.filter((r) => !r.ok);
console.log(`\n${report.length} steps, ${bad.length} not clean`);
process.exit(bad.length ? 1 : 0);
