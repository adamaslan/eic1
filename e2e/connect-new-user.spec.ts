import { expect, test, type Page } from "@playwright/test";

/**
 * The NEW-USER connect-link journey (no vault yet, no handle yet): a brand-new recipient
 * taps a connect link, creates a vault, and finishes in the connect dialog, which asks for
 * a handle inline (prefilled) and saves it in the same explicit "Add and open chat" tap.
 * No connect happens without that tap.
 */

test.setTimeout(240_000);

let vaultCounter = 0;

async function stubShareCapture(page: Page) {
  await page.addInitScript(() => {
    const shared: string[] = [];
    (window as unknown as { __shared: string[] }).__shared = shared;
    Object.defineProperty(navigator.clipboard, "writeText", { value: async (text: string) => { shared.push(text); }, configurable: true });
  });
}

async function createVault(page: Page, handle?: string) {
  vaultCounter += 1;
  const passphrase = `connect-new-user-passphrase-${Date.now()}-${vaultCounter}`;
  if (new URL(page.url()).pathname !== "/") await page.goto("/");
  await page.getByRole("link", { name: "Create or open your vault" }).first().click();
  await page.getByLabel("Passphrase", { exact: true }).fill(passphrase);
  await page.getByLabel("Confirm passphrase").fill(passphrase);
  await page.getByRole("button", { name: "Create vault" }).click();
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
  if (handle) {
    await page.goto("/connections");
    await page.getByLabel("Handle").fill(handle);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Handle saved.")).toBeVisible();
  }
}

async function lastSharedLink(page: Page): Promise<string> {
  const text = await page.evaluate(() => (window as unknown as { __shared: string[] }).__shared.at(-1));
  expect(text).toBeTruthy();
  const link = text!.split(/\s+/).find((token) => token.startsWith("http"));
  expect(link).toBeTruthy();
  return link!;
}

test("new recipient joins from the link in one step, with an inline handle", async ({ browser }) => {
  const ownerContext = await browser.newContext();
  const friendContext = await browser.newContext();
  const owner = await ownerContext.newPage();
  const friend = await friendContext.newPage();
  await stubShareCapture(owner);

  await createVault(owner, "ada-owner");
  await owner.goto("/connections");
  await owner.getByRole("button", { name: "Text my connect link" }).click();
  await expect(owner.getByText(/Connect link copied/)).toBeVisible();
  const link = await lastSharedLink(owner);
  expect(link).toContain("?connect=");

  // A malformed overlong optional fragment must not veto the bounded public card.
  const oversizedOptional = new URL(link);
  oversizedOptional.hash = `relay=${"x".repeat(8_000)}`;

  // New user: lands on the link with no vault, creates one (no handle yet).
  await friend.goto(oversizedOptional.toString(), { waitUntil: "domcontentloaded" });
  await createVault(friend);
  await expect(friend.getByText("A friend wants to connect")).toBeVisible();

  // One-step join: the dialog asks for a handle inline, prefilled with a suggestion, and
  // the same tap saves it, connects, and opens the chat. No trip to Connections.
  const handleField = friend.getByLabel("Handle", { exact: true });
  await expect(handleField).toHaveValue(/^friend-[0-9a-z]{4}$/);
  await handleField.fill("");
  await expect(friend.getByRole("button", { name: "Add and open chat" })).toBeDisabled();
  await handleField.fill("fynn-friend");
  await friend.getByRole("button", { name: "Add and open chat" }).click();
  await expect(friend).toHaveURL(/\/chat\//);
  await friend.getByRole("link", { name: "Connections", exact: true }).click();
  await expect(friend).toHaveURL(/\/connections/);
  await expect(friend.getByText("@ada-owner").first()).toBeVisible();

  await ownerContext.close();
  await friendContext.close();
});
