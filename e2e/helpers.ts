import { type Page, expect } from "@playwright/test";

export const USERS = {
  daniel: { email: "daniel@example.com", password: "tripsplit123", name: "Daniel" },
  maya: { email: "maya@example.com", password: "tripsplit123", name: "Maya" },
} as const;

/** Log in through the real form and wait for the Trip List. */
export async function login(
  page: Page,
  who: keyof typeof USERS = "daniel",
  password?: string,
) {
  const u = USERS[who];
  await page.goto("/login");
  await page.getByPlaceholder("you@example.com").fill(u.email);
  await page.locator('input[name="password"]').fill(password ?? u.password);
  await page.getByRole("button", { name: "Log In" }).click();
  await expect(page.getByText("Your trips")).toBeVisible({ timeout: 30_000 });
}

/** Open a named trip from the Trip List and land on its Home screen. */
export async function openTrip(page: Page, name: string) {
  await page.getByRole("link", { name: new RegExp(name) }).first().click();
  await expect(page).toHaveURL(/\/trips\/[^/]+\/home/, { timeout: 30_000 });
  // Wait for the add-expense FAB and for the page to settle, so tests that cut
  // the network next don't do it mid-load (a failed in-flight RSC/prefetch
  // fetch can swap in the error boundary, which has no FAB).
  await expect(page.getByRole("button", { name: "Add expense" })).toBeVisible({
    timeout: 30_000,
  });
  await page.waitForLoadState("networkidle").catch(() => {});
}

/** The local Mailpit inbox the Supabase stack delivers auth emails to. */
export const MAILPIT = "http://127.0.0.1:54324";
