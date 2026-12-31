import { describe, expect, it } from "vitest";
import { filledPairs, formatThisOrThat, formatTwoTruthsReveal, formatTwoTruthsStart, openTwoTruths, parseGameCard, withReveal } from "./chat-games";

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

describe("filled pairs", () => {
  it("drops blank rows, so one or two pairs make a game, and keeps a half-filled row to report", () => {
    expect(formatThisOrThat(filledPairs([["Tea", "Coffee"], ["", " "], ["", ""]])).ok).toBe(true);
    expect(formatThisOrThat(filledPairs([["Tea", ""], ["", ""]])).ok).toBe(false);
  });
});

describe("the game waiting for a reveal", () => {
  const start = "🎲 Two truths and a lie\n1) a\n2) b\n3) c\nWhich one is the lie? Reply with the number.";
  const sent = (body: string, threadAuthorId = "bob") => ({ direction: "out" as const, body, threadAuthorId });

  it("is found when the game was added below text already in the box, and closed by a reveal added the same way", () => {
    expect(openTwoTruths([sent(`hello\n\n${start}`)], "bob")?.statements).toEqual(["a", "b", "c"]);
    expect(openTwoTruths([sent(start), sent("ok\n\n🎲 Two truths and a lie: the lie was 2) b")], "bob")).toBeNull();
  });

  it("ignores the thread of the chat that was open before", () => {
    expect(openTwoTruths([sent(start, "carol")], "bob")).toBeNull();
  });

  it("is not taken from a message the friend sent", () => {
    expect(openTwoTruths([{ direction: "in", body: start, threadAuthorId: "bob" }], "bob")).toBeNull();
  });
});

describe("this or that numbering", () => {
  it("leaves differently numbered text as plain text", () => {
    expect(parseGameCard("🎲 This or that\n7. Tea or Coffee?\nReply with your picks, in order.")).toBeNull();
  });
});

describe("picking a different lie before sending", () => {
  it("replaces the unsent reveal and keeps the text above it", () => {
    const first = withReveal("ok then", ["a", "b", "c"], 2);
    expect(first.ok && withReveal(first.value, ["a", "b", "c"], 3)).toEqual({ ok: true, value: "ok then\n\n🎲 Two truths and a lie: the lie was 3) c" });
    const alone = withReveal("", ["a", "b", "c"], 1);
    expect(alone.ok && withReveal(alone.value, ["a", "b", "c"], 2)).toEqual({ ok: true, value: "🎲 Two truths and a lie: the lie was 2) b" });
  });
});
