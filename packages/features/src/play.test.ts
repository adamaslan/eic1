import { describe, expect, it } from "vitest";
import {
  BINGO_SQUARES, DAY_COLORS, PHOTO_PROMPTS, bingoCard, colorMatchPercent, colorOfDay, coverCrop,
  dayIndex, gridCells, helloOpeners, passportStamps, promptOfDay, shuffle, wrapText,
} from "./play";

describe("daily picks", () => {
  it("are stable within a local day and move on the next", () => {
    const morning = new Date(2026, 11, 31, 0, 5);
    const night = new Date(2026, 11, 31, 23, 55);
    expect(promptOfDay(morning)).toBe(promptOfDay(night));
    expect(dayIndex(new Date(2027, 0, 1))).toBe(dayIndex(night) + 1);
    expect(PHOTO_PROMPTS).toContain(promptOfDay(night));
    expect(DAY_COLORS).toContain(colorOfDay(night));
  });
});

describe("colorMatchPercent", () => {
  const pixels = (...rgb: number[][]) => rgb.flatMap(([r, g, b]) => [r!, g!, b!, 255]);
  it("counts only saturated pixels near the hue, across the red wrap-around", () => {
    expect(colorMatchPercent(pixels([230, 30, 30], [30, 30, 230]), 3)).toBe(50);
    expect(colorMatchPercent(pixels([230, 30, 60]), 3)).toBe(100);
  });
  it("ignores grey, black, white and empty pictures", () => {
    expect(colorMatchPercent(pixels([128, 128, 128], [0, 0, 0], [255, 255, 255]), 0)).toBe(0);
    expect(colorMatchPercent([], 0)).toBe(0);
  });
});

describe("shuffle and bingo", () => {
  it("deals the same card for the same seed and nine different squares", () => {
    expect(bingoCard(7)).toEqual(bingoCard(7));
    expect(new Set(bingoCard(7)).size).toBe(9);
    expect(shuffle(BINGO_SQUARES, 3).slice().sort()).toEqual([...BINGO_SQUARES].sort());
    expect(bingoCard(1)).not.toEqual(bingoCard(2));
  });
});

describe("helloOpeners", () => {
  it("leads with the bio when there is one", () => {
    const openers = helloOpeners("maya", "  I bake   bread ", 4);
    expect(openers).toHaveLength(3);
    expect(openers[0]).toContain('"I bake bread"');
    expect(helloOpeners("maya", "", 4).every((line) => line.includes("@maya") && !line.includes("bio"))).toBe(true);
  });
});

describe("passportStamps", () => {
  const earned = (input: Parameters<typeof passportStamps>[0]) => passportStamps(input).filter((s) => s.earned).map((s) => s.id);
  it("starts with only the meeting stamp", () => {
    expect(earned({ connectionId: "a", messages: [], items: [] })).toEqual(["met"]);
  });
  it("counts only this friend's messages and posts", () => {
    expect(earned({
      connectionId: "a",
      messages: [{ threadAuthorId: "a", direction: "out" }, { threadAuthorId: "b", direction: "in" }],
      items: [
        { authorId: "a", likedByMe: true, likedBy: [] },
        { authorId: null, likedByMe: false, likedBy: ["a"] },
      ],
    })).toEqual(["met", "hello", "post", "cheer", "fan"]);
  });
});

describe("picture maths", () => {
  it("crops the long side from the centre", () => {
    expect(coverCrop({ width: 200, height: 100 }, { width: 50, height: 50 })).toEqual({ x: 50, y: 0, width: 100, height: 100 });
  });
  it("lays out a grid with gaps", () => {
    const grid = gridCells(3, 2, { width: 10, height: 10 }, 2);
    expect(grid).toMatchObject({ width: 26, height: 26 });
    expect(grid.cells[2]).toEqual({ x: 2, y: 14, width: 10, height: 10 });
  });
  it("wraps words and splits one that cannot fit", () => {
    const measure = (value: string) => value.length;
    expect(wrapText("one two three", 7, measure)).toEqual(["one two", "three"]);
    expect(wrapText("abcdefgh", 3, measure)).toEqual(["abc", "def", "gh"]);
  });
});
