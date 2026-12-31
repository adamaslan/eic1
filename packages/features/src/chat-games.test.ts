import { describe, expect, it } from "vitest";
import { formatThisOrThat, formatTwoTruthsReveal, formatTwoTruthsStart, parseGameCard } from "./chat-games";

describe("two truths and a lie message", () => {
  it("formats three statements without saying which one is the lie", () => {
    const result = formatTwoTruthsStart(["I have jumped from a plane", "I can juggle", "I was born in Ohio"]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toBe(
      "🎲 Two truths and a lie\n1) I have jumped from a plane\n2) I can juggle\n3) I was born in Ohio\nWhich one is the lie? Reply with the number.",
    );
    expect(result.value).not.toMatch(/lie was/);
  });

  it("rejects anything other than three non-empty statements", () => {
    expect(formatTwoTruthsStart(["a", "b"]).ok).toBe(false);
    expect(formatTwoTruthsStart(["a", "  ", "c"]).ok).toBe(false);
    expect(formatTwoTruthsStart(["a", "b", "x".repeat(161)]).ok).toBe(false);
  });

  it("collapses newlines so a statement cannot inject lines", () => {
    const result = formatTwoTruthsStart(["one\n2) fake", "two", "three"]);
    expect(result.ok && result.value.split("\n")).toHaveLength(5);
  });

  it("reveals the lie only in the reveal message", () => {
    const result = formatTwoTruthsReveal(["a", "b", "c"], 2);
    expect(result).toEqual({ ok: true, value: "🎲 Two truths and a lie: the lie was 2) b" });
  });
});

describe("this or that message", () => {
  it("lists pairs and rejects empty lists or empty choices", () => {
    const result = formatThisOrThat([["Beach", "Mountains"], ["Tea", "Coffee"]]);
    expect(result).toEqual({
      ok: true,
      value: "🎲 This or that\n1. Beach or Mountains?\n2. Tea or Coffee?\nReply with your picks, in order.",
    });
    expect(formatThisOrThat([]).ok).toBe(false);
    expect(formatThisOrThat([["Beach", " "]]).ok).toBe(false);
  });
});

describe("parseGameCard", () => {
  it("round-trips every game message it formats", () => {
    const start = formatTwoTruthsStart(["a", "b", "c"]);
    expect(start.ok && parseGameCard(start.value)).toEqual({ kind: "two-truths", phase: "start", statements: ["a", "b", "c"] });
    const reveal = formatTwoTruthsReveal(["a", "b", "c"], 3);
    expect(reveal.ok && parseGameCard(reveal.value)).toEqual({ kind: "two-truths", phase: "reveal", lie: 3, statement: "c" });
    const pairs = formatThisOrThat([["Beach", "Mountains"]]);
    expect(pairs.ok && parseGameCard(pairs.value)).toEqual({ kind: "this-or-that", picks: [{ a: "Beach", b: "Mountains" }] });
  });

  it("returns null for ordinary messages, including ones that only look similar", () => {
    expect(parseGameCard("hello there")).toBeNull();
    expect(parseGameCard("🎲 Two truths and a lie")).toBeNull();
    expect(parseGameCard("🎲 Two truths and a lie\n1) a\n2) b\nWhich one is the lie? Reply with the number.")).toBeNull();
    expect(parseGameCard("🎲 Two truths and a lie: the lie was 9) x")).toBeNull();
    expect(parseGameCard("🎲 This or that\n1. just text\nReply with your picks, in order.")).toBeNull();
  });
});
