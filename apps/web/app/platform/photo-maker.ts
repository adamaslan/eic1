import { coverCrop, gridCells, wrapText, type Box } from "@veil/features";
import { downloadBlob } from "./download";

// Draws the Play pictures on a canvas. Everything stays on this device; canvas output
// carries no EXIF, so no location or camera data travels with a shared picture.

export type Picture = ImageBitmap;

const HAND = "'Comic Sans MS', 'Bradley Hand', cursive";
const UI = "Tahoma, Verdana, sans-serif";

function canvasOf(width: number, height: number, fill: string) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot draw pictures.");
  context.fillStyle = fill;
  context.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, context };
}

function cover(context: CanvasRenderingContext2D, picture: Picture, box: Box) {
  const crop = coverCrop(picture, box);
  context.drawImage(picture, crop.x, crop.y, crop.width, crop.height, box.x, box.y, box.width, box.height);
}

function lines(context: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, lineHeight: number, max: number) {
  wrapText(text, width, (value) => context.measureText(value).width)
    .slice(0, max)
    .forEach((line, index) => context.fillText(line, x, y + index * lineHeight));
}

export function drawPostcard(picture: Picture, message: string, from: string) {
  const { canvas, context } = canvasOf(1200, 1600, "#fbf6e9");
  cover(context, picture, { x: 40, y: 40, width: 1120, height: 740 });
  context.fillStyle = "#c9bfa6";
  context.fillRect(40, 820, 1120, 4);
  context.fillRect(760, 870, 3, 660);
  context.strokeStyle = "#c0392b";
  context.lineWidth = 6;
  context.setLineDash([14, 10]);
  context.strokeRect(940, 880, 200, 240);
  context.setLineDash([]);
  context.fillStyle = "#c0392b";
  context.font = `bold 28px ${UI}`;
  context.textAlign = "center";
  context.fillText("EVERYBODY", 1040, 990);
  context.fillText("IS COOL ★", 1040, 1035);
  context.textAlign = "left";
  context.fillStyle = "#2b2b2b";
  context.font = `44px ${HAND}`;
  lines(context, message || "Wish you were here!", 60, 930, 660, 66, 9);
  context.font = `36px ${HAND}`;
  if (from) context.fillText(`love, @${from}`, 800, 1480);
  return canvas;
}

export function drawPolaroid(picture: Picture, caption: string) {
  const { canvas, context } = canvasOf(1100, 1300, "#2e7d7a");
  context.translate(550, 650);
  context.rotate(-0.035);
  context.shadowColor = "rgba(0,0,0,0.35)";
  context.shadowBlur = 30;
  context.shadowOffsetY = 14;
  context.fillStyle = "#fffdf8";
  context.fillRect(-460, -560, 920, 1120);
  context.shadowColor = "transparent";
  cover(context, picture, { x: -420, y: -520, width: 840, height: 840 });
  context.fillStyle = "#222";
  context.font = `52px ${HAND}`;
  context.textAlign = "center";
  lines(context, caption, 0, 410, 820, 66, 2);
  return canvas;
}

export function drawBooth(pictures: Picture[], caption: string) {
  const cell = { width: 600, height: 450 };
  const grid = gridCells(4, 1, cell, 30);
  const { canvas, context } = canvasOf(grid.width, grid.height + 90, "#111");
  grid.cells.forEach((box, index) => cover(context, pictures[index % pictures.length]!, box));
  context.fillStyle = "#fff";
  context.font = `40px ${HAND}`;
  context.textAlign = "center";
  lines(context, caption || "photo booth", grid.width / 2, grid.height + 45, cell.width, 44, 1);
  return canvas;
}

export function drawGrid(pictures: (Picture | undefined)[], title: string, columns: number, cellSize: number, labels?: string[]) {
  const grid = gridCells(labels?.length ?? pictures.length, columns, { width: cellSize, height: cellSize }, 18);
  const header = title ? 100 : 0;
  const { canvas, context } = canvasOf(grid.width, grid.height + header, "#ffffff");
  context.fillStyle = "#000080";
  context.textAlign = "center";
  context.font = `bold 46px ${UI}`;
  if (title) lines(context, title, grid.width / 2, 68, grid.width - 40, 50, 1);
  grid.cells.forEach((box, index) => {
    const placed = { ...box, y: box.y + header };
    const picture = pictures[index];
    if (picture) cover(context, picture, placed);
    else {
      context.fillStyle = "#dfdfdf";
      context.fillRect(placed.x, placed.y, placed.width, placed.height);
    }
    const label = labels?.[index];
    if (!label) return;
    context.fillStyle = picture ? "rgba(0,0,0,0.6)" : "transparent";
    context.fillRect(placed.x, placed.y + placed.height - 56, placed.width, 56);
    context.fillStyle = picture ? "#fff" : "#333";
    context.font = `bold 26px ${UI}`;
    lines(context, label, placed.x + placed.width / 2, placed.y + placed.height - 20, placed.width - 16, 28, 1);
  });
  return canvas;
}

export function drawErrorMeme(picture: Picture, message: string) {
  const scale = Math.min(1, 1200 / Math.max(picture.width, picture.height));
  const width = Math.max(700, Math.round(picture.width * scale));
  const height = Math.max(600, Math.round(picture.height * scale));
  const { canvas, context } = canvasOf(width, height, "#008080");
  cover(context, picture, { x: 0, y: 0, width, height });
  const box = { x: width * 0.08, y: height * 0.5 - 150, width: width * 0.84, height: 320 };
  context.fillStyle = "#c0c0c0";
  context.fillRect(box.x, box.y, box.width, box.height);
  context.fillStyle = "#fff";
  context.fillRect(box.x, box.y, box.width, 4);
  context.fillRect(box.x, box.y, 4, box.height);
  context.fillStyle = "#000";
  context.fillRect(box.x, box.y + box.height - 4, box.width, 4);
  context.fillRect(box.x + box.width - 4, box.y, 4, box.height);
  context.fillStyle = "#000080";
  context.fillRect(box.x + 8, box.y + 8, box.width - 16, 52);
  context.fillStyle = "#fff";
  context.font = `bold 30px ${UI}`;
  context.fillText("Error", box.x + 22, box.y + 45);
  context.fillStyle = "#c00";
  context.beginPath();
  context.arc(box.x + 70, box.y + 140, 40, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "#fff";
  context.textAlign = "center";
  context.font = `bold 52px ${UI}`;
  context.fillText("✕", box.x + 70, box.y + 159);
  context.textAlign = "left";
  context.fillStyle = "#000";
  context.font = `32px ${UI}`;
  lines(context, message || "Too much fun. Cannot continue.", box.x + 135, box.y + 125, box.width - 165, 42, 3);
  const ok = { x: box.x + box.width / 2 - 80, y: box.y + box.height - 75, width: 160, height: 52 };
  context.strokeStyle = "#000";
  context.lineWidth = 3;
  context.strokeRect(ok.x, ok.y, ok.width, ok.height);
  context.textAlign = "center";
  context.fillText("OK", ok.x + 80, ok.y + 37);
  return canvas;
}

export function drawTradingCard(avatar: Picture, handle: string, facts: string[]) {
  const { canvas, context } = canvasOf(750, 1050, "#f2cc2f");
  context.fillStyle = "#fffdf2";
  context.fillRect(30, 30, 690, 990);
  context.fillStyle = "#000080";
  context.fillRect(55, 55, 640, 90);
  context.fillStyle = "#fff";
  context.font = `bold 46px ${UI}`;
  context.textAlign = "center";
  lines(context, `@${handle}`, 375, 115, 600, 50, 1);
  context.fillStyle = "#bfe3e0";
  context.fillRect(55, 170, 640, 420);
  const size = 340;
  context.imageSmoothingEnabled = false;
  context.drawImage(avatar, 375 - size / 2, 210, size, size);
  context.textAlign = "left";
  context.fillStyle = "#222";
  context.font = `34px ${UI}`;
  facts.filter((fact) => fact.trim()).slice(0, 3).forEach((fact, index) => lines(context, `★ ${fact}`, 70, 660 + index * 120, 610, 44, 2));
  context.textAlign = "center";
  context.font = `26px ${UI}`;
  context.fillText("Everybody is Cool · collect your friends", 375, 995);
  return canvas;
}

/** Reads the canvas down to a small square, enough for a color score. */
export function samplePixels(picture: Picture): Uint8ClampedArray {
  const { context } = canvasOf(80, 80, "#fff");
  // The whole photo, stretched: the score is a share of its area, so nothing may be cropped.
  context.drawImage(picture, 0, 0, 80, 80);
  return context.getImageData(0, 0, 80, 80).data;
}

export function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The picture could not be made."))), "image/png"),
  );
}

export type PictureShare = "shared" | "downloaded" | "cancelled";

export async function sharePicture(blob: Blob, filename: string, title: string): Promise<PictureShare> {
  const file = new File([blob], filename, { type: blob.type });
  if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return "shared";
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === "AbortError") return "cancelled";
    }
  }
  downloadBlob(filename, blob);
  return "downloaded";
}
