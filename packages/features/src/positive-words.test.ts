import { expect, it } from "vitest";
import { POSITIVE_WORDS } from "./positive-words";

it("lists unique lowercase words under their own letter", () => {
  for (const [letter, words] of Object.entries(POSITIVE_WORDS)) {
    expect(letter).toMatch(/^[A-Z]$/);
    expect(words.length).toBeGreaterThan(0);
    expect(new Set(words).size).toBe(words.length);
    for (const word of words) expect(word).toMatch(new RegExp(`^${letter.toLowerCase()}[a-z]+$`));
  }
});
