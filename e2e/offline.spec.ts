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

  // S3 — a replay that hits an expired JWT refreshes the session and succeeds,
  // rather than failing silently. The first add_expense replay is forced to 401
  // (as an expired token would); the provider must refresh and retry.
  test("S3: a replay after JWT expiry refreshes and succeeds", async ({
    page,
    context,
  }) => {
    const label = `JWT retry ${Date.now()}`;
    await login(page, "daniel");
    await openTrip(page, "Bali 2026");

    let rpcCalls = 0;
    await page.route("**/rest/v1/rpc/add_expense", async (route) => {
      rpcCalls += 1;
      if (rpcCalls === 1) {
        await route.fulfill({
          status: 401,
          contentType: "application/json",
          body: JSON.stringify({ code: "PGRST301", message: "JWT expired" }),
        });
      } else {
        await route.continue();
      }
    });

    await context.setOffline(true);
    await addExpenseInOverlay(page, label, "25");
    await expect(page.getByTestId("queued-pending")).toContainText(label);

    await context.setOffline(false);
    // Despite the 401 on the first attempt, it refreshes, retries, and lands.
    await expect(expenseRow(page, label)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("queued-failed")).toHaveCount(0);
    expect(rpcCalls).toBeGreaterThanOrEqual(2);
  });

  // S4 — a permanently-rejected write surfaces as a resolvable failure and does
  // not block the rest of the queue. The poison write is injected straight into
  // IndexedDB with a bogus trip id (the RPC rejects it as "not a member"); a
  // valid write queued via the UI must still sync past it.
  test("S4: a poison write surfaces and doesn't block the queue", async ({
    page,
    context,
  }) => {
    const valid = `Valid past poison ${Date.now()}`;
    await login(page, "daniel");
    await openTrip(page, "Bali 2026");

    await context.setOffline(true);
    await addExpenseInOverlay(page, valid, "15"); // queued, valid
    await expect(page.getByTestId("queued-pending")).toContainText(valid);

    // Inject a poison write directly into the queue store.
    await page.evaluate(() => {
      const token = crypto.randomUUID(); // valid uuid -> fails on membership, not type
      return new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("tripsplit", 1);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction("write_queue", "readwrite");
          tx.objectStore("write_queue").put({
            clientToken: token,
            kind: "expense",
            rpc: "add_expense",
            tripId: "bad",
            description: "Poison item",
            enqueuedAt: Date.now() + 1,
            attempts: 0,
            status: "pending",
            args: {
              p_trip_id: "00000000-0000-0000-0000-000000000000",
              p_description: "Poison item",
              p_category: "food",
              p_amount_minor: 100,
              p_currency: "ILS",
              p_paid_by: "00000000-0000-0000-0000-000000000000",
              p_split_method: "equal",
              p_splits: [],
              p_date: "2026-10-01",
              p_note: null,
              p_exchange_rate: null,
              p_converted_amount_minor: null,
              p_rate_approximate: false,
              p_client_token: token,
            },
          });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
        open.onerror = () => reject(open.error);
      });
    });

    // Reconnect: the valid write syncs, the poison one becomes a visible failure.
    await context.setOffline(false);
    await expect(expenseRow(page, valid)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("queued-failed")).toContainText("Poison item");
    // The valid write did not get stuck behind the poison one.
    await expect(page.getByTestId("queued-pending")).toHaveCount(0);

    // And the poison failure is resolvable.
    await page.getByRole("button", { name: "Discard" }).click();
    await expect(page.getByTestId("queued-failed")).toHaveCount(0);
  });

  // S6 — a foreign-currency expense added offline uses the cached rate, and the
  // rate shown offline is the rate that gets saved.
  test("S6: a foreign-currency offline add uses the cached rate", async ({
    page,
    context,
  }) => {
    const label = `USD dinner ${Date.now()}`;
    await login(page, "daniel");
    await openTrip(page, "Bali 2026");

    // As if the form had fetched and cached USD->ILS while online.
    await page.evaluate(() =>
      localStorage.setItem(
        "tripsplit:fxrate:USD:ILS",
        JSON.stringify({ rate: "3.72", date: "2026-10-01", cachedAt: Date.now() }),
      ),
    );

    await context.setOffline(true);
    await page.getByRole("button", { name: "Add expense" }).click();
    const dialog = page.getByRole("dialog", { name: "Add expense" });
    await dialog.getByLabel("Currency").selectOption("USD");
    await dialog.locator('input[name="description"]').fill(label);
    await dialog.locator('input[name="amount"]').fill("10");
    await dialog.getByRole("button", { name: "Add expense" }).click();

    await expect(page.getByTestId("queued-pending")).toContainText(label);

    await context.setOffline(false);
    await expect(expenseRow(page, label)).toBeVisible({ timeout: 30_000 });
    // 10 USD * 3.72 (cached) = 37.20 ILS — proves the cached rate was saved.
    await expect(page.getByText(/₪37\.20/)).toBeVisible();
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
