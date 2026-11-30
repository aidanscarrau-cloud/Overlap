import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import type { E2EState } from "./global-setup";

export const state = (): E2EState => JSON.parse(readFileSync("e2e/.state.json", "utf8"));

export async function signIn(page: Page, email: string, password: string) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem("overlap-install-hint", "no");
    } catch {}
  });
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.locator("button.btn.primary[type=submit]").click();
  await expect(page).not.toHaveURL(/\/login/, { timeout: 30_000 });
}

export async function useClub(page: Page, clubId: string) {
  await page.context().addCookies([{ name: "overlap-club", value: clubId, url: page.url() }]);
}
