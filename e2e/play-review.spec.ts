import { expect, test, type Page } from "@playwright/test";

/** Regressions for the review findings on the Play screens. */

test.setTimeout(90_000);

/** Lets a test slow down one chosen image decode, and counts live blob URLs. */
async function instrument(page: Page) {
  await page.addInitScript(() => {
    const state = { slow: [] as number[], live: new Set<string>() };
    Object.assign(window, { __t: state });
    const decode = window.createImageBitmap.bind(window);
    window.createImageBitmap = (async (...args: Parameters<typeof decode>) => {
      const wait = state.slow.shift() ?? 0;
      await new Promise((resolve) => setTimeout(resolve, wait));
      return decode(...args);
    }) as typeof window.createImageBitmap;
    const make = URL.createObjectURL.bind(URL);
    const drop = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (value) => { const url = make(value); state.live.add(url); return url; };
    URL.revokeObjectURL = (url) => { state.live.delete(url); drop(url); };
  });
}
const slowNextDecode = (page: Page, ms: number) =>
  page.evaluate((wait) => (window as unknown as { __t: { slow: number[] } }).__t.slow.push(wait), ms);
const liveUrls = (page: Page) => page.evaluate(() => (window as unknown as { __t: { live: Set<string> } }).__t.live.size);

async function createVault(page: Page) {
  await page.goto("/unlock");
  await page.getByLabel("Passphrase", { exact: true }).fill("synthetic-play-passphrase");
  await page.getByLabel("Confirm passphrase").fill("synthetic-play-passphrase");
  await page.getByRole("button", { name: "Create vault" }).click();
  await expect(page.getByRole("button", { name: "Lock" })).toBeVisible();
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Feed", exact: true }).click();
}

async function openGame(page: Page, name: string) {
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Play", exact: true }).click();
  await page.getByRole("link", { name, exact: true }).click();
}

async function png(page: Page, width: number, height: number, middle?: string) {
  const data = await page.evaluate(([w, h, centre]) => {
    const canvas = document.createElement("canvas");
    canvas.width = w as number;
    canvas.height = h as number;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#e0342b";
    context.fillRect(0, 0, canvas.width, canvas.height);
    if (centre) {
      context.fillStyle = centre as string;
      context.fillRect((canvas.width - canvas.height) / 2, 0, canvas.height, canvas.height);
    }
    return canvas.toDataURL("image/png").split(",")[1]!;
  }, [width, height, middle ?? ""] as const);
  return { name: "photo.png", mimeType: "image/png", buffer: Buffer.from(data, "base64") };
}

const chooser = (page: Page) => page.locator('input[type="file"][aria-label="Choose photos"]');

test("trading card: different facts never share a preview, and the latest face wins", async ({ page }) => {
  await instrument(page);
  await createVault(page);
  await openGame(page, "Trading card");
  const faces = page.getByRole("group", { name: "Pick your face" }).getByRole("button");
  await slowNextDecode(page, 1200);
  await faces.nth(0).click();
  await faces.nth(1).click();
  await page.waitForTimeout(1800);
  await expect(faces.nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Make picture" })).toBeEnabled();

  await page.getByLabel("Fact 1").fill("a|b");
  await page.getByLabel("Fact 2").fill("c");
  await page.getByRole("button", { name: "Make picture" }).click();
  await expect(page.getByRole("img", { name: "Trading card preview" })).toBeVisible();
  await page.getByLabel("Fact 1").fill("a");
  await page.getByLabel("Fact 2").fill("b|c");
  await expect(page.getByRole("img", { name: "Trading card preview" })).toHaveCount(0);
});

test("a replaced photo is released", async ({ page }) => {
  await instrument(page);
  await createVault(page);
  await openGame(page, "Polaroid");
  const photo = await png(page, 320, 240);
  await chooser(page).setInputFiles(photo);
  await expect(page.getByRole("list", { name: "Chosen photos" })).toBeVisible();
  const before = await liveUrls(page);
  for (const name of ["two.png", "three.png"]) {
    await chooser(page).setInputFiles({ ...photo, name });
    await expect(page.getByRole("img", { name })).toBeVisible();
  }
  expect(await liveUrls(page)).toBe(before);
});

test("two quick picks for one bingo square keep only the last", async ({ page }) => {
  await instrument(page);
  await createVault(page);
  await openGame(page, "Photo bingo");
  const square = page.locator('input[type="file"][aria-label^="Photo for "]').first();
  const photo = await png(page, 320, 240);
  await slowNextDecode(page, 1000);
  await square.setInputFiles(photo);
  const second = await png(page, 200, 240);
  await square.setInputFiles({ ...second, name: "second.png" });
  await page.waitForTimeout(1600);
  // The second pick is the one on the square (200 px wide, the first was 320).
  const shown = square.locator("xpath=..").locator("img");
  await expect.poll(() => shown.evaluate((node) => (node as HTMLImageElement).naturalWidth)).toBe(200);
  // One photo URL for the one square; the late first pick adds nothing.
  expect(await liveUrls(page)).toBe(1);
});

test("a save that finishes late does not mark the newer preview", async ({ page }) => {
  await instrument(page);
  await createVault(page);
  await openGame(page, "Polaroid");
  await chooser(page).setInputFiles(await png(page, 320, 240));
  await page.getByRole("button", { name: "Make picture" }).click();
  await expect(page.getByRole("img", { name: "Polaroid preview" })).toBeVisible();
  await slowNextDecode(page, 1500);
  await page.getByRole("button", { name: "Save as a private post" }).click();
  await page.getByRole("button", { name: "Make picture" }).click();
  await page.waitForTimeout(3000);
  await expect(page.getByRole("img", { name: "Polaroid preview" })).toBeVisible();
  await expect(page.getByText("Saved to your posts.")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save as a private post" })).toBeEnabled();
  // The earlier save really happened: it is one of this month's posts.
  await openGame(page, "Month in photos");
  await expect(page.getByRole("checkbox", { name: "Polaroid" })).toHaveCount(1);
});

test("removing the shown photo does not cancel the one still loading", async ({ page }) => {
  await instrument(page);
  await createVault(page);
  await openGame(page, "Polaroid");
  const photo = await png(page, 320, 240);
  await chooser(page).setInputFiles({ ...photo, name: "a.png" });
  await expect(page.getByRole("img", { name: "a.png" })).toBeVisible();
  await slowNextDecode(page, 1000);
  await chooser(page).setInputFiles({ ...photo, name: "b.png" });
  await page.getByRole("button", { name: "Remove a.png" }).click();
  await expect(page.getByRole("img", { name: "b.png" })).toBeVisible();
});

test("color hunt scores the whole photo, not its centre square", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 0, 1, 12));
  await createVault(page);
  await openGame(page, "Color hunt");
  const name = await page.locator("b").first().innerText();
  const colour = await page.locator('span[aria-hidden="true"][style*="background"]').evaluate((node) => getComputedStyle(node).backgroundColor);
  const data = await page.evaluate((target) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1280;
    canvas.height = 320;
    const context = canvas.getContext("2d")!;
    context.fillStyle = target;
    context.fillRect(0, 0, 1280, 320);
    context.fillStyle = "#808080";
    context.fillRect(480, 0, 320, 320);
    return canvas.toDataURL("image/png").split(",")[1]!;
  }, colour);
  await chooser(page).setInputFiles({ name: "wide.png", mimeType: "image/png", buffer: Buffer.from(data, "base64") });
  await expect(page.getByRole("status").filter({ hasText: `of your photo is ${name}` })).toHaveText(/^7[0-9]% /);
});

test("the photo of the day changes after midnight", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 2, 3, 23, 58) });
  await createVault(page);
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Play", exact: true }).click();
  const prompt = page.getByText("Everyone gets the same one today:").locator("xpath=following-sibling::p[1]");
  const before = await prompt.innerText();
  await page.clock.fastForward("05:00");
  await expect(prompt).not.toHaveText(before);
});

test("an opener never replaces an unsent message", async ({ browser }) => {
  const person = async (handle: string) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.addInitScript(() => {
      const shared: string[] = [];
      Object.assign(window, { __shared: shared });
      Object.defineProperty(navigator, "share", { value: async ({ text }: { text: string }) => { shared.push(text); }, configurable: true });
    });
    await page.goto("/unlock");
    await page.getByLabel("Passphrase", { exact: true }).fill(`synthetic-${handle}-passphrase`);
    await page.getByLabel("Confirm passphrase").fill(`synthetic-${handle}-passphrase`);
    await page.getByRole("button", { name: "Create vault" }).click();
    await expect(page.getByRole("button", { name: "Lock" })).toBeVisible();
    await page.goto("/connections");
    await page.getByLabel("Handle").fill(handle);
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Handle saved.")).toBeVisible();
    return { context, page };
  };
  const alice = await person("alice");
  const bob = await person("bob");
  try {
    await alice.page.getByRole("button", { name: "Text my connect link" }).click();
    await expect(alice.page.getByText(/Connect link shared/)).toBeVisible();
    const text = await alice.page.evaluate(() => (window as unknown as { __shared: string[] }).__shared.at(-1)!);
    await bob.page.goto(text.match(/https?:\/\/\S+/)![0]);
    await bob.page.getByRole("button", { name: "Add and open chat" }).click();
    const openers = bob.page.getByRole("list", { name: "Ways to say hello" });
    await expect(openers).toBeVisible();
    await bob.page.getByLabel("Message", { exact: true }).fill("half a sentence I typed");
    await expect(openers).toHaveCount(0);
  } finally {
    await alice.context.close();
    await bob.context.close();
  }
});
