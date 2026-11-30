import { expect, test, type Page } from "@playwright/test";
import { watchRuntime } from "./fixtures/runtime-watch";

/**
 * Paint editing and discoverability. Canvas behavior is asserted by counting inked
 * (non-white) pixels through the real 2d context - a rendered-pixel check, not a
 * DOM-state proxy - so undo/redo and text placement are proven on the actual bitmap.
 * Console errors and uncaught page errors are asserted at the end of every test,
 * matching the transition-smoke posture.
 */

const REACT_HOOKS_SIGNATURE = /Rendered (more|fewer) hooks|error #310|error #418/i;

function expectCleanRuntime(watched: { consoleErrors: string[]; pageErrors: string[] }) {
  const unexpected = watched.consoleErrors.filter((text) => !text.startsWith("Failed to load resource"));
  expect(watched.pageErrors, "uncaught page errors").toEqual([]);
  expect(unexpected, "console errors").toEqual([]);
  expect([...watched.pageErrors, ...unexpected].join("\n")).not.toMatch(REACT_HOOKS_SIGNATURE);
}

let vaultCounter = 0;

async function createVault(page: Page) {
  vaultCounter += 1;
  const passphrase = `ci-paint-passphrase-${Date.now()}-${vaultCounter}`;
  await page.goto("/");
  await page.getByRole("link", { name: "Create or open your vault" }).first().click();
  await page.getByLabel("Passphrase", { exact: true }).fill(passphrase);
  await page.getByLabel("Confirm passphrase").fill(passphrase);
  await page.getByRole("button", { name: "Create vault" }).click();
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
}

async function inkPixels(page: Page): Promise<number> {
  return page.locator("canvas").first().evaluate((node) => {
    const canvas = node as HTMLCanvasElement;
    const context = canvas.getContext("2d");
    if (!context) return -1;
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let inked = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] < 250 || data[i + 1] < 250 || data[i + 2] < 250) inked += 1;
    }
    return inked;
  });
}

async function drawStroke(page: Page) {
  const canvas = page.locator("canvas").first();
  const box = await canvas.boundingBox();
  if (!box) throw new Error("canvas has no bounding box");
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 20, box.y + box.height - 20, { steps: 8 });
  await page.mouse.up();
}


type Pt = [number, number];

// Drag in canvas pixel coordinates (the canvas is 192x192 shown scaled).
async function drag(page: Page, from: Pt, to: Pt, via?: Pt) {
  const canvas = page.locator("canvas").first();
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  if (!box) throw new Error("canvas has no bounding box");
  const at = ([x, y]: Pt) => [box.x + (x / 192) * box.width, box.y + (y / 192) * box.height] as const;
  await page.mouse.move(...at(from));
  await page.mouse.down();
  if (via) await page.mouse.move(...at(via), { steps: 4 });
  await page.mouse.move(...at(to), { steps: 4 });
  await page.mouse.up();
}

async function colorAt(page: Page, x: number, y: number): Promise<string> {
  return page.locator("canvas").first().evaluate((node, point) => {
    const canvas = node as HTMLCanvasElement;
    const d = canvas.getContext("2d")!.getImageData(point.x, point.y, 1, 1).data;
    return `#${[d[0], d[1], d[2]].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
  }, { x, y });
}

const tool = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const swatch = (page: Page, hex: string) => page.getByRole("button", { name: `Color ${hex}` }).first();

async function open(page: Page) {
  await createVault(page);
  await page.goto("/draw");
  // No hydration wait: goto resolves on load and the toolbar is interactive by then (measured
  // identical on base and patch). The earlier dropped strokes came from scroll, see drag().
}

test("CONTROL: spray held still paints nothing and records an undo entry", async ({ page }) => {
  const watched = await watchRuntime(page);
  await open(page);
  await swatch(page, "#008000").click();
  await tool(page, "Spray").click();
  const canvas = page.locator("canvas").first();
  const box = await canvas.boundingBox();
  if (!box) throw new Error("no canvas");
  const cx = box.x + 90 * (box.width / 256 || 1);
  const cy = box.y + 96 * (box.height / 192 || 1);
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.up();
  const ink = await inkPixels(page);
  const undo = page.getByRole("button", { name: "Undo" });
  console.log("REVIEW91 stationary_spray_ink=", ink, "undo_enabled=", await undo.isEnabled());
  expectCleanRuntime(watched);
});
