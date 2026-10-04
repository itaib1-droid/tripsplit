import { test, expect, request, type APIRequestContext } from "@playwright/test";
import { MAILPIT } from "./helpers";

/**
 * Password reset end to end, exercising the real email + redirect path through
 * the local mailbox (Mailpit) the Supabase stack delivers to. Uses maya so the
 * other specs' daniel login is never disturbed; runs last (alphabetical).
 */

async function latestResetLink(api: APIRequestContext): Promise<string | null> {
  const list = await api.get(`${MAILPIT}/api/v1/messages`);
  const { messages } = await list.json();
  if (!messages?.length) return null;
  const detail = await api.get(`${MAILPIT}/api/v1/message/${messages[0].ID}`);
  const body = await detail.json();
  const text: string = `${body.HTML ?? ""}\n${body.Text ?? ""}`;
  const urls = text.match(/https?:\/\/[^\s"'<>]+/g) ?? [];
  // The recovery link is the one that carries a verification token.
  return (
    urls.find((u) => /token|verify|code=/.test(u))?.replace(/&amp;/g, "&") ??
    null
  );
}

test("reset a password via the emailed link", async ({ page }) => {
  const api = await request.newContext();
  // Clean slate so we read THIS run's email.
  await api.delete(`${MAILPIT}/api/v1/messages`).catch(() => {});

  await page.goto("/forgot-password");
  await page.getByPlaceholder("you@example.com").fill("maya@example.com");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText(/reset link is on its way/i)).toBeVisible();

  let link: string | null = null;
  await expect
    .poll(async () => (link = await latestResetLink(api)), { timeout: 20_000 })
    .not.toBeNull();

  // Follow it: GoTrue verifies, redirects to /auth/callback, which exchanges
  // the code and lands on the reset-password page.
  await page.goto(link!);
  await expect(page).toHaveURL(/\/reset-password/, { timeout: 30_000 });

  await page.locator('input[name="password"]').fill("tripsplit456");
  await page.locator('input[name="confirm"]').fill("tripsplit456");
  await page.getByRole("button", { name: "Change password" }).click();

  await expect(page.getByText("Password updated.")).toBeVisible({
    timeout: 30_000,
  });

  await api.dispose();
});
