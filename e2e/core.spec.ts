import { test, expect } from "@playwright/test";
import { login, openTrip } from "./helpers";

// The expense row (a link) is the unambiguous handle — the same description
// also shows in the activity feed, so plain getByText matches two elements.
const expenseRow = (page: import("@playwright/test").Page, name: string | RegExp) =>
  page.getByRole("link", { name: typeof name === "string" ? new RegExp(name) : name });

test.describe("core journey", () => {
  test("log in and see the seeded Bali balance", async ({ page }) => {
    await login(page, "daniel");
    await expect(page.getByRole("link", { name: /Bali 2026/ })).toBeVisible();

    await openTrip(page, "Bali 2026");

    // Seed: Daniel paid 220, Maya paid 80, each owes 150, Maya repaid 20.
    // => Maya owes Daniel 50.00 (ILS). The heading animates character by
    // character with non-breaking spaces, so match whitespace-tolerantly.
    await expect(page.getByText(/Maya\s+owes\s+Daniel/)).toBeVisible();
    // Anchor on the symbol so this doesn't also match the "each owes" ₪150.00.
    await expect(page.getByText(/₪50\.00/)).toBeVisible();
  });

  test("add an expense, then delete it with undo", async ({ page }) => {
    await login(page, "daniel");
    await openTrip(page, "Bali 2026");

    // Add via the overlay (the FAB opens a drawer — no navigation).
    await page.getByRole("button", { name: "Add expense" }).click();
    const dialog = page.getByRole("dialog", { name: "Add expense" });
    await dialog.locator('input[name="description"]').fill("Taxi to airport");
    await dialog.locator('input[name="amount"]').fill("100");
    await dialog.getByRole("button", { name: "Add expense" }).click();

    // Online: the write flushes immediately and the row appears on Home.
    await expect(expenseRow(page, "Taxi to airport")).toBeVisible({ timeout: 30_000 });

    // Open it from the full expenses list and delete it.
    await page.goto(page.url().replace(/\/home.*$/, "/expenses"));
    await expenseRow(page, "Taxi to airport").click();
    await expect(page).toHaveURL(/\/expenses\/[^/]+$/);
    await page.getByRole("button", { name: "Delete expense" }).click();
    await page.getByRole("button", { name: "Yes, delete" }).click();

    // Back on Home, the row is gone and an Undo offer appears.
    await expect(page).toHaveURL(/\/home/, { timeout: 30_000 });
    await expect(expenseRow(page, "Taxi to airport")).toHaveCount(0);

    // Undo restores it.
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(expenseRow(page, "Taxi to airport")).toBeVisible({ timeout: 30_000 });
  });
});
