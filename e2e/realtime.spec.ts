import { test, expect } from "@playwright/test";
import { login, openTrip } from "./helpers";

/**
 * The single most valuable test for a two-person shared app: an expense added
 * by one partner must appear for the other with no manual reload. RealtimeSync
 * subscribes to the trip's rows and refreshes the server components on change.
 */
test("an expense one partner adds shows up for the other in realtime", async ({
  browser,
}) => {
  const danielCtx = await browser.newContext();
  const mayaCtx = await browser.newContext();
  const daniel = await danielCtx.newPage();
  const maya = await mayaCtx.newPage();

  try {
    await login(daniel, "daniel");
    await login(maya, "maya");
    await openTrip(daniel, "Bali 2026");
    await openTrip(maya, "Bali 2026");

    const label = `Realtime ${Date.now()}`;

    await daniel.getByRole("button", { name: "Add expense" }).click();
    const dialog = daniel.getByRole("dialog", { name: "Add expense" });
    await dialog.locator('input[name="description"]').fill(label);
    await dialog.locator('input[name="amount"]').fill("42");
    await dialog.getByRole("button", { name: "Add expense" }).click();
    await expect(dialog).toBeHidden({ timeout: 30_000 });

    // Maya never reloaded — realtime brings the new row to her Home. The label
    // shows in both the expense list and the activity feed, so scope to the
    // expense row (a link) to stay unambiguous.
    await expect(
      maya.getByRole("link", { name: new RegExp(label) }),
    ).toBeVisible({ timeout: 30_000 });
  } finally {
    await danielCtx.close();
    await mayaCtx.close();
  }
});
