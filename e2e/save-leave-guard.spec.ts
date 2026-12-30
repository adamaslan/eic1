import { expect, test, type Page } from "@playwright/test";

/**
 * Leaving the page while a save is still encrypting used to drop the entry silently. Encryption is
 * held open here so the page is always left before "Saved" appears, instead of depending on timing.
 */

async function openJournal(page: Page) {
  await page.addInitScript(() => {
    const control = window as unknown as { __holdSaves: boolean; __releaseSaves: () => void };
    control.__holdSaves = false;
    const released = new Promise<void>((resolve) => { control.__releaseSaves = resolve; });
    const encrypt = SubtleCrypto.prototype.encrypt;
    SubtleCrypto.prototype.encrypt = async function (this: SubtleCrypto, ...args: Parameters<SubtleCrypto["encrypt"]>) {
      if (control.__holdSaves) await released;
      return encrypt.apply(this, args);
    };
  });
  await page.goto("/");
  await page.getByRole("link", { name: "Create or open your vault" }).first().click();
  await page.getByLabel("Passphrase", { exact: true }).fill("ci-leave-guard-passphrase");
  await page.getByLabel("Confirm passphrase").fill("ci-leave-guard-passphrase");
  await page.getByRole("button", { name: "Create vault" }).click();
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
  await page.goto("/tools/journal");
  await expect(page.getByText("Entries (0)")).toBeVisible();
}

test("leaving before Saved asks first, and staying keeps the journal entry", async ({ page }) => {
  await openJournal(page);
  const dialogs: string[] = [];
  page.on("dialog", async (dialog) => {
    dialogs.push(dialog.type());
    await dialog.dismiss(); // Dismissing a beforeunload prompt means "stay on this page".
  });

  await page.getByLabel("What is on your mind?").fill("left before it was saved");
  await page.evaluate(() => { (window as unknown as { __holdSaves: boolean }).__holdSaves = true; });
  await page.getByRole("button", { name: "🔒 Save entry" }).click();
  await expect(page.getByRole("button", { name: "Encrypting…" })).toBeVisible();

  // Reload is a real way to leave. It is refused when the person stays, so do not wait for a load.
  await page.evaluate(() => { setTimeout(() => location.reload(), 0); });
  await expect.poll(() => dialogs, { timeout: 10_000 }).toEqual(["beforeunload"]);

  await page.evaluate(() => (window as unknown as { __releaseSaves: () => void }).__releaseSaves());
  await expect(page.getByText("Saved - encrypted in this vault.")).toBeVisible();

  // Once saved, leaving is silent again and the entry is really in storage.
  await page.reload();
  await expect(page.getByText("Entries (1)")).toBeVisible();
  await expect(page.getByText("left before it was saved")).toBeVisible();
  expect(dialogs).toEqual(["beforeunload"]);
});
