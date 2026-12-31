import { expect, test, type Page } from "@playwright/test";
import { unexpectedConsoleErrors, watchRuntime } from "./fixtures/runtime-watch";

/** The Play screens: every one mounts, pictures can be made and kept, games respond. */

async function createVault(page: Page) {
  await page.goto("/unlock");
  await page.getByLabel("Passphrase", { exact: true }).fill("synthetic-play-passphrase");
  await page.getByLabel("Confirm passphrase").fill("synthetic-play-passphrase");
  await page.getByRole("button", { name: "Create vault" }).click();
  // Creating a vault lands on the signed-in home page. Move to a desktop screen without a reload.
  await expect(page.getByRole("button", { name: "Lock" })).toBeVisible();
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Feed", exact: true }).click();
  await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Play", exact: true })).toBeVisible();
}

/** A real red PNG, drawn in the browser. */
async function redPhoto(page: Page) {
  const data = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 240;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#e0342b";
    context.fillRect(0, 0, 320, 240);
    return canvas.toDataURL("image/png").split(",")[1]!;
  });
  return { name: "red.png", mimeType: "image/png", buffer: Buffer.from(data, "base64") };
}

/** Moves within the app, so the unlocked vault is kept without a reload. */
async function openGame(page: Page, name: string) {
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Play", exact: true }).click();
  await page.getByRole("link", { name, exact: true }).click();
}

async function makePicture(page: Page, title: string) {
  await page.getByRole("button", { name: "Make picture" }).click();
  await expect(page.getByRole("img", { name: `${title} preview` })).toBeVisible();
}

test("picture makers make, share and keep a picture", async ({ page }) => {
  const watched = await watchRuntime(page);
  await createVault(page);
  const photo = await redPhoto(page);

  for (const [name, title] of [
    ["Postcard maker", "Postcard"],
    ["Polaroid", "Polaroid"],
    ["Photo booth strip", "Photo booth strip"],
    ["Error message memes", "Error message"],
  ] as const) {
    await openGame(page, name);
    await page.locator('input[type="file"][aria-label="Choose photos"]').setInputFiles(photo);
    await makePicture(page, title);
  }

  await openGame(page, "Collage");
  await page.locator('input[type="file"][aria-label="Choose photos"]').setInputFiles([photo, { ...photo, name: "two.png" }]);
  await makePicture(page, "Collage");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /Share picture/ }).click();
  expect((await download).suggestedFilename()).toBe("eic-picture.png");
  await page.getByRole("button", { name: "Save as a private post" }).click();
  await expect(page.getByText("Saved to your posts.")).toBeVisible();

  await openGame(page, "Trading card");
  await page.getByRole("group", { name: "Pick your face" }).getByRole("button").first().click();
  await page.getByLabel("Fact 1").fill("Collects odd spoons");
  await makePicture(page, "Trading card");

  await openGame(page, "Month in photos");
  await page.getByRole("checkbox", { name: "Collage" }).check();
  await expect(page.getByRole("button", { name: "Make picture" })).toBeEnabled();
  await page.getByRole("button", { name: "Make picture" }).click();
  await expect(page.getByRole("img", { name: /^My .* preview$/ })).toBeVisible();

  expect(watched.pageErrors).toEqual([]);
  expect(unexpectedConsoleErrors(watched.consoleErrors)).toEqual([]);
});

test("games respond", async ({ page }) => {
  const watched = await watchRuntime(page);
  await createVault(page);
  const photo = await redPhoto(page);

  await openGame(page, "Color hunt");
  await page.locator('input[type="file"][aria-label="Choose photos"]').setInputFiles(photo);
  await expect(page.getByRole("status").filter({ hasText: "% of your photo is" })).toBeVisible();

  await openGame(page, "Photo bingo");
  const squares = page.locator('input[type="file"][aria-label^="Photo for "]');
  await expect(squares).toHaveCount(9);
  for (const index of [0, 1, 2]) {
    await squares.nth(index).setInputFiles(photo);
    await expect(page.getByRole("status").filter({ hasText: index === 2 ? "BINGO" : `${index + 1} of 9` })).toBeVisible();
  }
  await makePicture(page, "Photo bingo");

  await openGame(page, "Matching pairs");
  await page.getByRole("button", { name: "Card 1, face down" }).click();
  await expect(page.getByRole("button", { name: /^Card 1: / })).toBeVisible();

  await openGame(page, "Question deck");
  await page.getByRole("button", { name: "Next card" }).click();
  await expect(page.getByText("Card 2 of 8")).toBeVisible();

  await openGame(page, "Friend passport");
  await expect(page.getByText("No friends yet.")).toBeVisible();

  expect(watched.pageErrors).toEqual([]);
  expect(unexpectedConsoleErrors(watched.consoleErrors)).toEqual([]);
});

test("photo of the day prefills a post, and a saved photo asks who it is for", async ({ page }) => {
  await createVault(page);
  const photo = await redPhoto(page);
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Play", exact: true }).click();
  await page.getByRole("button", { name: /Post yours/ }).click();
  await expect(page.getByLabel("Title")).not.toHaveValue("");
  await page.locator('input[type="file"][aria-label="Choose photos"]').setInputFiles(photo);
  await expect(page.getByText(/smaller/)).toBeVisible();
  await page.getByRole("button", { name: /Encrypt & save/ }).click();
  const ask = page.getByRole("region", { name: "Who is it for?" });
  await expect(ask).toBeVisible();
  await ask.getByRole("link", { name: "Share it with anyone or a friend" }).click();
  await expect(page).toHaveURL(/\/item\/.+/);
});
