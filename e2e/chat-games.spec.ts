import { expect, test, type Page } from "@playwright/test";

/** Chat games between two synthetic vaults: nothing leaves the box until Send is tapped. */
test.setTimeout(240_000);
// Sending would write synthetic messages to whatever relay a hosted build points at.
test.skip(!!(process.env.DEPLOY_PREVIEW_URL || process.env.EIC_TARGET_URL), "Local only.");

async function createVault(page: Page, name: string) {
  const passphrase = `chat-games-${name}-${Date.now()}`;
  if (new URL(page.url()).pathname !== "/") await page.goto("/");
  await page.getByRole("link", { name: "Create or open your vault" }).first().click();
  await page.getByLabel("Passphrase", { exact: true }).fill(passphrase);
  await page.getByLabel("Confirm passphrase").fill(passphrase);
  await page.getByRole("button", { name: "Create vault" }).click();
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
}

test("games go into the message box, send as cards, and offer the reveal", async ({ browser }, testInfo) => {
  const ownerContext = await browser.newContext();
  const friendContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const owner = await ownerContext.newPage();
  const page = await friendContext.newPage();
  await owner.addInitScript(() => {
    Object.defineProperty(navigator.clipboard, "writeText", { value: async (text: string) => { (window as unknown as { __link: string }).__link = text; }, configurable: true });
  });

  await owner.goto("/");
  await createVault(owner, "owner");
  await owner.goto("/connections");
  await owner.getByLabel("Handle").fill("ada-owner");
  await owner.getByRole("button", { name: "Save", exact: true }).click();
  await expect(owner.getByText("Handle saved.")).toBeVisible();
  await owner.getByRole("button", { name: "Text my connect link" }).click();
  await expect(owner.getByText(/Connect link copied/)).toBeVisible();
  const link = (await owner.evaluate(() => (window as unknown as { __link: string }).__link)).split(/\s+/).find((t) => t.startsWith("http"))!;

  await page.goto(link, { waitUntil: "domcontentloaded" });
  await createVault(page, "friend");
  await page.getByLabel("Handle", { exact: true }).fill("fynn-friend");
  await page.getByRole("button", { name: "Add and open chat" }).click();
  await expect(page).toHaveURL(/\/chat\//);

  const box = page.getByLabel("Message", { exact: true });
  const thread = page.getByRole("list", { name: "Messages" });
  const send = page.getByRole("button", { name: "Send", exact: true });
  await box.fill("hello");

  await page.getByRole("button", { name: /Two truths and a lie/ }).click();
  await page.getByLabel("Statement 1").fill("I can juggle");
  await page.getByLabel("Statement 2").fill("I was born on a boat");
  await page.getByLabel("Statement 3").fill("I have met a llama");
  await page.screenshot({ path: testInfo.outputPath("two-truths-form-desktop.png"), fullPage: true });
  // Enter must build the game, not send the text already in the box.
  await page.getByLabel("Statement 3").press("Enter");
  await expect(box).toHaveValue(/^hello\n\n🎲 Two truths and a lie\n1\) I can juggle/);
  await expect(thread).toHaveCount(0);

  await send.click();
  await expect(box).toHaveValue("");
  await expect(page.getByText("Reveal the lie:")).toBeVisible();
  await page.getByRole("button", { name: "2", exact: true }).click();
  await expect(box).toHaveValue("🎲 Two truths and a lie: the lie was 2) I was born on a boat");
  await send.click();
  await expect(page.getByText("Reveal the lie:")).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: /This or that/ }).click();
  await page.getByLabel("Choice A, pair 1").fill("Beach");
  await page.getByLabel("Choice B, pair 1").fill("Mountains");
  await page.screenshot({ path: testInfo.outputPath("this-or-that-form-phone.png"), fullPage: true });
  // One pair with the other rows left blank is a game.
  await page.getByRole("button", { name: "Put in message box" }).click();
  await expect(box).toHaveValue("🎲 This or that\n1. Beach or Mountains?\nReply with your picks, in order.");
  await send.click();
  await expect(thread.getByText("1. Beach or Mountains?")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("cards-phone.png"), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({ path: testInfo.outputPath("cards-desktop.png"), fullPage: true });

  await ownerContext.close();
  await friendContext.close();
});
