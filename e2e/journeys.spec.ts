import { test, expect } from "@playwright/test";
import { signIn, state, useClub } from "./helpers";

/* The journeys that matter most. If any of these fail, the push shouldn't go live. */

test.describe.configure({ mode: "serial" });

test("front page and privacy page load, with security headers", async ({ page }) => {
  const res = await page.goto("/");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const h = res!.headers();
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["x-content-type-options"]).toBe("nosniff");
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { name: /data breach/i })).toBeVisible();
});

test("a wrong password is refused, and sign-in links can't send people to other sites", async ({ page }) => {
  const s = state();
  await page.goto("/login");
  await page.fill("#email", s.admin.email);
  await page.fill("#password", "not-the-password");
  await page.locator("button.btn.primary[type=submit]").click();
  await expect(page.getByText(/invalid|incorrect|wrong/i).first()).toBeVisible();
  // A crafted link: after signing in it must stay on this site.
  await page.goto("/login?next=" + encodeURIComponent("/\\evil.example.com"));
  await page.fill("#email", s.admin.email);
  await page.fill("#password", s.admin.password);
  await page.locator("button.btn.primary[type=submit]").click();
  await expect(page).toHaveURL(/\/home/);
  expect(new URL(page.url()).host).not.toContain("evil");
});

test("admin: home works and a training session can be planned", async ({ page }) => {
  const s = state();
  await signIn(page, s.admin.email, s.admin.password);
  await useClub(page, s.clubId);
  await page.goto("/home");
  await expect(page.getByRole("heading", { name: /Good (morning|afternoon|evening), Alex/ })).toBeVisible();
  await page.goto("/sessions");
  await page.getByRole("button", { name: /Plan a session/i }).first().click();
  const title = `E2E session ${s.run}`;
  await page.fill("#s-title", title);
  await page.getByRole("button", { name: "Save session" }).click();
  await expect(page.getByText(title).first()).toBeVisible();
});

test("deleting a session can be undone", async ({ page }) => {
  const s = state();
  await signIn(page, s.admin.email, s.admin.password);
  await useClub(page, s.clubId);
  await page.goto("/sessions");
  const title = `E2E session ${s.run}`;
  await page.getByText(title).first().click();
  await page.getByRole("button", { name: /^Delete/ }).first().click();
  await page.getByRole("button", { name: "Click again to confirm" }).click();
  await expect(page.locator(".toast")).toContainText("Session deleted");
  await page.getByRole("button", { name: "Undo" }).click();
  await page.waitForTimeout(8000); // past the moment it would have been deleted
  await page.reload();
  await expect(page.getByText(title).first()).toBeVisible();
});

test("admin: adding a player works (this broke after update 38)", async ({ page }) => {
  const s = state();
  await signIn(page, s.admin.email, s.admin.password);
  await useClub(page, s.clubId);
  await page.goto("/squad");
  await page.getByRole("button", { name: "Add player" }).first().click();
  const name = `Ezra Test ${s.run}`;
  await page.fill("#p-name", name);
  await page.getByRole("button", { name: "Save player" }).click();
  await expect(page.locator(".toast")).not.toContainText(/error|failed|no field/i);
  await expect(page.getByText(name).first()).toBeVisible();
});

test("a family accepts a trial offer (this broke after update 38)", async ({ page }) => {
  const s = state();
  await page.goto(`/t/offer/${s.offerToken}`);
  await expect(page.getByRole("heading", { name: new RegExp(`${s.offerPlayer} has been offered`) })).toBeVisible();
  await page.getByRole("button", { name: "Accept the place" }).click();
  await expect(page.getByRole("heading", { name: /Welcome to/ })).toBeVisible();
  await expect(page.getByText(/Invite code/)).toBeVisible();
});

test("a parent joins with an invite code and says their child is coming", async ({ page }) => {
  const s = state();
  await signIn(page, s.parent.email, s.parent.password);
  await expect(page).toHaveURL(/onboarding/);
  await page.fill("#invite-code", s.parent.code);
  // A family invite asks who's joining: the player themselves, or a parent.
  await page.getByText(/parent or guardian/).click();
  await page.getByRole("button", { name: "Join club" }).click();
  await expect(page).toHaveURL(/\/home/, { timeout: 30_000 });
  const yes = page.getByRole("button", { name: /Yes/ }).first();
  if (await yes.count()) {
    await yes.click();
    await expect(page.locator(".toast")).toContainText(/coming|Thanks/i);
  }
});

test("a parent can chat in the team chat but never sees the coaches' chat or staff pages", async ({ page }) => {
  const s = state();
  await signIn(page, s.parent.email, s.parent.password);
  await useClub(page, s.clubId);
  await page.goto("/chat");
  await expect(page.getByText("Coaches & staff")).toHaveCount(0);
  await page.getByRole("button", { name: /U12 Mixed team/ }).first().click();
  const msg = `Hello from the test ${s.run}`;
  await page.getByPlaceholder("Message").fill(msg);
  await page.getByPlaceholder("Message").press("Enter");
  await expect(page.getByText(msg).first()).toBeVisible();
  await page.goto("/analysis");
  await expect(page.getByText(/for coaching staff|isn.t switched on/i)).toBeVisible();
  await page.goto("/fitness");
  await expect(page.getByText(/kept by your coaches|isn.t switched on/i)).toBeVisible();
  await expect(page.getByText(/\$60 a month/)).toHaveCount(0); // families never see prices
});

test("the admin sees the parent's message, and owns the club", async ({ page }) => {
  const s = state();
  await signIn(page, s.admin.email, s.admin.password);
  await useClub(page, s.clubId);
  await page.goto("/chat");
  await page.getByRole("button", { name: /U12 Mixed team/ }).first().click();
  await expect(page.getByText(`Hello from the test ${s.run}`).first()).toBeVisible();
  await page.goto("/club#settings"); // the owner card is under the Club settings tab
  await expect(page.locator("#owner")).toContainText(/You own/);
});

test("guessing invite codes is blocked after 10 tries", async ({ page }) => {
  const s = state();
  await signIn(page, s.parent.email, s.parent.password);
  let last = 0;
  for (let i = 0; i < 11; i++) {
    last = await page.evaluate(async (i) => (await fetch("/api/join", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: `NOPE${i}` }) })).status, i);
  }
  expect(last).toBe(429);
});

test("a coach can remind families who haven't replied, once a day", async ({ page }) => {
  const s = state();
  await signIn(page, s.admin.email, s.admin.password);
  await useClub(page, s.clubId);
  await page.goto("/home");
  const remind = page.getByRole("button", { name: /^Remind \d+/ }).first();
  if (await remind.count()) {
    await remind.click();
    await expect(page.locator(".toast")).toContainText(/Reminder sent|already been reminded/);
  }
});

test("a coach can drag a player onto the pitch and onto the bench", async ({ page }) => {
  const s = state();
  await signIn(page, s.admin.email, s.admin.password);
  await useClub(page, s.clubId);
  await page.context().addCookies([{ name: "overlap-team", value: s.u12Team, url: page.url() }]);
  await page.goto("/matches");
  await page.getByText("Drag Test FC").first().click();
  await page.getByRole("tab", { name: /Squad/ }).click();
  const grip = page.locator(".drag-grip").first();
  const drag = async (from: { x: number; y: number; width: number; height: number }, to: { x: number; y: number; width: number; height: number }) => {
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 });
    await page.mouse.up();
  };
  await drag((await grip.boundingBox())!, (await page.locator(".pl-slot").first().boundingBox())!);
  await expect(page.locator(".pl-slot").first()).not.toHaveAttribute("data-empty", "true");
  await drag((await page.locator(".pl-slot").first().boundingBox())!, (await page.locator(".bench-strip").boundingBox())!);
  await expect(page.locator(".bench-chip")).toHaveCount(1);
});

test("a coach sees which families haven't joined, and season cards work", async ({ page }) => {
  const s = state();
  await signIn(page, s.admin.email, s.admin.password);
  await useClub(page, s.clubId);
  await page.context().addCookies([{ name: "overlap-team", value: s.u12Team, url: page.url() }]);
  await page.goto("/squad");
  await expect(page.locator("#join")).toContainText(/families? (haven.t|hasn.t) joined|Every family has joined/);
  await page.getByRole("button", { name: /Season cards/ }).click();
  await expect(page.getByRole("button", { name: /Send every family their card/ })).toBeVisible();
  // The season card picture for the parent's child.
  const res = await page.request.get(`/api/season/${s.childId}/card`);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("image/png");
});

test("previewing as a parent shows only what a parent sees (no coaches' chat)", async ({ page }) => {
  const s = state();
  await signIn(page, s.admin.email, s.admin.password);
  await useClub(page, s.clubId);
  await page.goto("/chat");
  await expect(page.getByText("Coaches & staff").first()).toBeVisible();
  await page.evaluate((pid) => sessionStorage.setItem("overlap-view-as", JSON.stringify({ role: "parent", playerId: pid })), s.childId);
  await page.goto("/chat");
  await expect(page.getByText(/Previewing/)).toBeVisible();
  await expect(page.getByText("Coaches & staff")).toHaveCount(0);
});

test("match day screen: when, who's coming, line-up and live score in one place", async ({ page }) => {
  const s = state();
  await signIn(page, s.admin.email, s.admin.password);
  await useClub(page, s.clubId);
  await page.context().addCookies([{ name: "overlap-team", value: s.u12Team, url: page.url() }]);
  await page.goto("/matches");
  await page.getByText("Live Test FC").first().click();
  await page.getByRole("link", { name: /match day screen/ }).click();
  await expect(page).toHaveURL(/\/matchday\//);
  await expect(page.getByRole("heading", { name: /Live Test FC/ })).toBeVisible();
  await expect(page.getByText("Who's coming")).toBeVisible();
  await expect(page.getByRole("button", { name: /Start match/ })).toBeVisible();
});

test("live score: a coach runs a match from kick-off to full time", async ({ page }) => {
  const s = state();
  await signIn(page, s.admin.email, s.admin.password);
  await useClub(page, s.clubId);
  await page.context().addCookies([{ name: "overlap-team", value: s.u12Team, url: page.url() }]);
  await page.goto("/matches");
  await page.getByText("Live Test FC").first().click();
  page.on("dialog", (d) => d.accept());
  await page.getByRole("button", { name: /Start match/ }).click();
  await expect(page.locator(".live-board")).toContainText("0–0");
  await page.getByRole("button", { name: /We scored/ }).click();
  await page.locator(".live-grid .btn").first().click();
  await page.getByRole("button", { name: "No assist" }).click();
  await expect(page.locator(".live-board")).toContainText("1–0");
  await page.getByRole("button", { name: "Full time" }).click();
  await expect(page.locator(".live-board")).toContainText("FULL TIME");
});

test("wet weather calls off a day's training and tells families once", async ({ page }) => {
  const s = state();
  await signIn(page, s.admin.email, s.admin.password);
  await useClub(page, s.clubId);
  await page.goto("/sessions");
  await page.getByRole("button", { name: /Wet weather/ }).first().click();
  page.on("dialog", (d) => d.accept());
  await page.getByRole("button", { name: /Cancel \d+ and tell families/ }).click();
  await expect(page.locator(".toast")).toContainText(/Called off/);
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
});

test("volunteer roster: a coach adds jobs and a parent takes one", async ({ browser }) => {
  test.setTimeout(150_000); // two people sign in
  const s = state();
  const coach = await browser.newPage();
  await signIn(coach, s.admin.email, s.admin.password);
  await useClub(coach, s.clubId);
  await coach.context().addCookies([{ name: "overlap-team", value: s.u12Team, url: coach.url() }]);
  await coach.goto("/roster");
  await coach.getByRole("button", { name: "Add jobs to games" }).click();
  await coach.getByRole("button", { name: /^Add to \d+ game/ }).click();
  await expect(coach.locator(".toast")).toContainText(/Added \d+ jobs?/);
  await coach.close();

  const parent = await browser.newPage();
  await signIn(parent, s.parent.email, s.parent.password);
  await useClub(parent, s.clubId);
  await parent.goto("/roster");
  await parent.getByRole("button", { name: "I'll do it" }).first().click();
  await expect(parent.locator(".toast")).toContainText(/You're on/);
  await parent.close();
});

test("a parent marks their child away and it shows for the coach", async ({ browser }) => {
  test.setTimeout(150_000); // two people sign in
  const s = state();
  const plus = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const parent = await browser.newPage();
  await signIn(parent, s.parent.email, s.parent.password);
  await useClub(parent, s.clubId);
  await parent.goto("/home");
  await parent.locator(".away").getByRole("button", { name: "Add dates" }).click();
  await parent.locator(".away input[type=date]").nth(0).fill(plus(1));
  await parent.locator(".away input[type=date]").nth(1).fill(plus(10));
  await parent.getByRole("button", { name: "Mark as away" }).click();
  await expect(parent.locator(".away")).toContainText(/is away/);
  await parent.close();

  const coach = await browser.newPage();
  await signIn(coach, s.admin.email, s.admin.password);
  await useClub(coach, s.clubId);
  await coach.context().addCookies([{ name: "overlap-team", value: s.u12Team, url: coach.url() }]);
  await coach.goto("/squad");
  await expect(coach.locator(".tag-away").first()).toBeVisible();
  await coach.close();
});

test("setup: admins get a members health check and families a welcome card", async ({ browser }) => {
  test.setTimeout(150_000); // two people sign in
  const s = state();
  const admin = await browser.newPage();
  await signIn(admin, s.admin.email, s.admin.password);
  await useClub(admin, s.clubId);
  await admin.goto("/club");
  await expect(admin.locator(".health")).toContainText(/Members health check/);
  await expect(admin.locator(".health")).toContainText(/players? (has|have) no family on Overlap/);
  await admin.close();

  const parent = await browser.newPage();
  await signIn(parent, s.parent.email, s.parent.password);
  await useClub(parent, s.clubId);
  await parent.goto("/home");
  // The welcome card shows until the family is set up (it hides itself once everything's done).
  if (await parent.locator("#welcome-h").count()) {
    await expect(parent.locator(".welcome").first()).toContainText(/Turn on notifications/);
    await parent.getByRole("button", { name: "Got it" }).click();
  }
  await expect(parent.locator("#welcome-h")).toHaveCount(0);
  await parent.close();
});

test("a made-up live score link shows nothing", async ({ page }) => {
  await page.goto("/live/not-a-real-link-not-a-real-link");
  await expect(page.getByRole("heading", { name: "Link not found" })).toBeVisible();
  await expect(page).toHaveURL(/\/live\//); // public: no sign-in redirect
});
