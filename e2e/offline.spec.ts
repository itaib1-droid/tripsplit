import { test, expect, type Page } from "@playwright/test";
import { login, openTrip } from "./helpers";

// See e2e/offline-queue.scenarios.md for the contract. These drive the real UI
// over a warm page (loaded online, then the connection drops) — the supported
// case. A cold start offline is out of scope by design (offline.html).

const expenseRow = (page: Page, name: string | RegExp) =>
  page.getByRole("link", { name: typeof name === "string" ? new RegExp(name) : name });

async function addExpenseInOverlay(page: Page, description: string, amount: string) {
  await page.getByRole("button", { name: "Add expense" }).click();
  const dialog = page.getByRole("dialog", { name: "Add expense" });
  await dialog.locator('input[name="description"]').fill(description);
  await dialog.locator('input[name="amount"]').fill(amount);
  await dialog.getByRole("button", { name: "Add expense" }).click();
}

test.describe("offline write queue", () => {
  // S1 — the gate: offline add syncs exactly once on reconnect.
  test("S1: an offline add syncs exactly once", async ({ page, context }) => {
    const label = `Offline taxi ${Date.now()}`;
    await login(page, "daniel");
    await openTrip(page, "Bali 2026"); // warm page, online

    await context.setOffline(true);
    await addExpenseInOverlay(page, label, "100");

    // Optimistically queued, not yet a real row.
    await expect(page.getByTestId("queued-pending")).toContainText(label);
    await expect(expenseRow(page, label)).toHaveCount(0);

    // Reconnect — the provider's health probe succeeds and the queue flushes.
    await context.setOffline(false);
    await expect(expenseRow(page, label)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("queued-pending")).toHaveCount(0);

    // Exactly one — the idempotency token means no duplicate on a fresh load.
    await page.reload();
    await expect(expenseRow(page, label)).toHaveCount(1);
  });

  // S2 — two expenses queued offline both sync.
  test("S2: two offline expenses both sync", async ({ page, context }) => {
    const a = `Offline A ${Date.now()}`;
    const b = `Offline B ${Date.now()}`;
    await login(page, "daniel");
    await openTrip(page, "Bali 2026");

    await context.setOffline(true);
    await addExpenseInOverlay(page, a, "11");
    await addExpenseInOverlay(page, b, "22");
    await expect(page.getByTestId("queued-pending")).toHaveCount(2);

    await context.setOffline(false);
    await expect(expenseRow(page, a)).toBeVisible({ timeout: 30_000 });
    await expect(expenseRow(page, b)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("queued-pending")).toHaveCount(0);
  });

  // S5 — the queued write survives a refresh while offline (IndexedDB), then
  // syncs on reconnect. (A cold load offline shows offline.html; the DATA still
  // persists and replays once the app can load again.)
  test("S5: a queued write survives a tab refresh while offline", async ({
    page,
    context,
  }) => {
    const label = `Survives refresh ${Date.now()}`;
    await login(page, "daniel");
    await openTrip(page, "Bali 2026");
    const homeUrl = page.url();

    await context.setOffline(true);
    await addExpenseInOverlay(page, label, "33");
    await expect(page.getByTestId("queued-pending")).toContainText(label);

    // Refresh while still offline. The shell may not render (offline.html), but
    // the queued write is in IndexedDB.
    await page.reload().catch(() => {});

    // Reconnect and load the app again — the surviving write replays.
    await context.setOffline(false);
    await page.goto(homeUrl);
    await expect(expenseRow(page, label)).toBeVisible({ timeout: 30_000 });
  });
});
