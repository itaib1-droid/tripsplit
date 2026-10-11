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
  // Wait for the add-expense FAB to render before returning, so tests that cut
  // the network next aren't doing it mid-load (the earlier flake: openTrip only
  // waited for the URL, so on a slow runner setOffline could land before the
  // page — and its FAB — had rendered). Not networkidle: RealtimeSync holds a
  // WebSocket open, so it never settles.
  await expect(page.getByRole("button", { name: "Add expense" })).toBeVisible({
    timeout: 30_000,
  });
}

/** The local Mailpit inbox the Supabase stack delivers auth emails to. */
export const MAILPIT = "http://127.0.0.1:54324";
