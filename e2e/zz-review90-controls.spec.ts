import { expect, test, type Page } from "@playwright/test";

// REVIEWER-ONLY negative controls for PR #90 (not committed). Synthetic content only.

let counter = 0;

async function createVault(page: Page, handle: string) {
  counter += 1;
  const passphrase = `review90-passphrase-${Date.now()}-${counter}`;
  if (new URL(page.url()).pathname !== "/") await page.goto("/");
  await page.getByRole("link", { name: "Create or open your vault" }).first().click();
  await page.getByLabel("Passphrase", { exact: true }).fill(passphrase);
  await page.getByLabel("Confirm passphrase").fill(passphrase);
  await page.getByRole("button", { name: "Create vault" }).click();
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
  await page.goto("/connections");
  await page.getByLabel("Handle").fill(handle);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Handle saved.")).toBeVisible();
}

async function stubBlockedWithAbortingShare(page: Page, mode: "abort" | "none" | "normal") {
  await page.addInitScript((shareMode: string) => {
    const w = window as unknown as { __shared: string[]; __downloads: string[] };
    w.__shared = [];
    w.__downloads = [];
    Object.defineProperty(navigator.clipboard, "writeText", {
      value: async () => { throw new DOMException("Write permission denied.", "NotAllowedError"); },
      configurable: true,
    });
    if (shareMode === "abort") {
      Object.defineProperty(navigator, "share", {
        value: async () => { throw new DOMException("User cancelled.", "AbortError"); },
        configurable: true,
      });
    } else if (shareMode === "normal") {
      Object.defineProperty(navigator, "share", {
        value: async (data: { text?: string }) => { w.__shared.push(data.text ?? ""); },
        configurable: true,
      });
    } else {
      Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
    }
    const originalCreateObjectURL = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob: Blob) => {
      void blob.text().then((text) => w.__downloads.push(text));
      return originalCreateObjectURL(blob);
    };
  }, mode);
}

function decodeText(link: string): string {
  const payload = link.split("#import=")[1];
  const base64 = payload.replaceAll("-", "+").replaceAll("_", "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const bundle = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(padded), (c) => c.charCodeAt(0)))) as { entry: { text: string } };
  return bundle.entry.text;
}

test("CONTROL cancel: aborted share sheet hands out nothing and changes no state", async ({ page }) => {
  await stubBlockedWithAbortingShare(page, "abort");
  await createVault(page, "cancelu");
  await page.goto("/tools/journal");
  await page.getByLabel("What is on your mind?").fill("cancel control entry");
  await page.getByRole("button", { name: "🔒 Save entry" }).click();
  await expect(page.getByText("Entries (1)")).toBeVisible();
  await page.getByRole("button", { name: "Share" }).click();
  await expect(page.getByRole("button", { name: "Open share sheet" })).toBeVisible();
  await page.getByRole("button", { name: "Open share sheet" }).click();
  // Give the handler time to settle; nothing should change.
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => (window as unknown as { __shared: string[] }).__shared.length)).toBe(0);
  expect(await page.evaluate(() => (window as unknown as { __downloads: string[] }).__downloads.length)).toBe(0);
  await expect(page.getByText("The share sheet did not complete")).toHaveCount(0);
  await expect(page.getByText("Shared from the sheet.")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open share sheet" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Download as file" })).toBeVisible();
});

test("CONTROL stale oversized rebuild: no old link is handed out, no link stays on screen", async ({ page }) => {
  await stubBlockedWithAbortingShare(page, "normal");
  await createVault(page, "oversizeu");
  await page.goto("/tools/journal");
  await page.getByLabel("What is on your mind?").fill("small original text");
  await page.getByRole("button", { name: "🔒 Save entry" }).click();
  await expect(page.getByText("Entries (1)")).toBeVisible();
  await page.getByRole("button", { name: "Share" }).click();
  await expect(page.getByRole("button", { name: "Open share sheet" })).toBeVisible();

  const row = page.locator("li", { hasText: "small original text" });
  await row.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Edit entry").fill("界".repeat(5000));
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Changes saved - encrypted in this vault.")).toBeVisible();
  await expect(page.getByText("still holds the entry's older text")).toBeVisible();

  await page.getByRole("button", { name: "Open share sheet" }).click();
  await expect(page.getByText("That entry is too big for a link. Nothing was shared.")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __shared: string[] }).__shared.length)).toBe(0);
  // Fallback choices are gone: no way to retry with the old link.
  await expect(page.getByRole("button", { name: "Open share sheet" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Download as file" })).toHaveCount(0);
  const bodyText = await page.evaluate(() => document.body.innerText);
  expect(bodyText).not.toContain("#import=");
  expect(bodyText).not.toContain("small original text");
});

test("CONTROL stale oversized rebuild via download: no file is produced", async ({ page }) => {
  await stubBlockedWithAbortingShare(page, "normal");
  await createVault(page, "oversizedl");
  await page.goto("/tools/journal");
  await page.getByLabel("What is on your mind?").fill("small original text two");
  await page.getByRole("button", { name: "🔒 Save entry" }).click();
  await expect(page.getByText("Entries (1)")).toBeVisible();
  await page.getByRole("button", { name: "Share" }).click();
  await expect(page.getByRole("button", { name: "Download as file" })).toBeVisible();

  const row = page.locator("li", { hasText: "small original text two" });
  await row.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Edit entry").fill("界".repeat(5000));
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("still holds the entry's older text")).toBeVisible();

  await page.getByRole("button", { name: "Download as file" }).click();
  await expect(page.getByText("That entry is too big for a link. Nothing was shared.")).toBeVisible();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as unknown as { __downloads: string[] }).__downloads.length)).toBe(0);
});

test("CONTROL stale download decodes to the EDITED text", async ({ page }) => {
  await stubBlockedWithAbortingShare(page, "normal");
  await createVault(page, "decodeu");
  await page.goto("/tools/journal");
  await page.getByLabel("What is on your mind?").fill("before the edit");
  await page.getByRole("button", { name: "🔒 Save entry" }).click();
  await expect(page.getByText("Entries (1)")).toBeVisible();
  await page.getByRole("button", { name: "Share" }).click();
  await expect(page.getByRole("button", { name: "Download as file" })).toBeVisible();

  const row = page.locator("li", { hasText: "before the edit" });
  await row.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Edit entry").fill("after the edit, current text");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("still holds the entry's older text")).toBeVisible();

  await page.getByRole("button", { name: "Download as file" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __downloads: string[] }).__downloads.length)).toBe(1);
  const downloaded = await page.evaluate(() => (window as unknown as { __downloads: string[] }).__downloads[0]);
  expect(decodeText(downloaded)).toBe("after the edit, current text");
});
