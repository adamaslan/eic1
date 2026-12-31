/**
 * Game messages for chat. A game is ordinary message text, so older app versions and the relay
 * see a plain readable line and nothing about the message format changes. Only the chat screen
 * turns a recognised body into a card. Pure logic: no I/O, no vault record kinds.
 *
 * The lie in Two truths and a lie is never in the start message. It goes out only in the reveal.
 */

import { MAX_STATEMENT_CHARS } from "./two-truths";

export const TWO_TRUTHS_TITLE = "🎲 Two truths and a lie";
export const THIS_OR_THAT_TITLE = "🎲 This or that";

export type LieNumber = 1 | 2 | 3;

export type GameCard =
  | { kind: "two-truths"; phase: "start"; statements: [string, string, string] }
  | { kind: "two-truths"; phase: "reveal"; lie: LieNumber; statement: string }
  | { kind: "this-or-that"; picks: Array<{ a: string; b: string }> };

export type GameValidation = { ok: true; value: string } | { ok: false; reason: string };

function cleanLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Start message for Two truths and a lie. Three statements, none of which says which is the lie. */
export function formatTwoTruthsStart(statements: readonly string[]): GameValidation {
  if (statements.length !== 3) return { ok: false, reason: "Write exactly three statements." };
  const cleaned = statements.map(cleanLine);
  if (cleaned.some((statement) => statement.length === 0)) return { ok: false, reason: "Each statement needs some words." };
  if (cleaned.some((statement) => [...statement].length > MAX_STATEMENT_CHARS)) {
    return { ok: false, reason: `Keep each statement under ${MAX_STATEMENT_CHARS} characters.` };
  }
  return {
    ok: true,
    value: [TWO_TRUTHS_TITLE, ...cleaned.map((statement, index) => `${index + 1}) ${statement}`), "Which one is the lie? Reply with the number."].join("\n"),
  };
}

/** Reveal message. Sent by the author only, after guessers have had their turn. */
export function formatTwoTruthsReveal(statements: readonly string[], lie: LieNumber): GameValidation {
  if (statements.length !== 3) return { ok: false, reason: "The round needs three statements." };
  const statement = cleanLine(statements[lie - 1] ?? "");
  return { ok: true, value: `${TWO_TRUTHS_TITLE}: the lie was ${lie}) ${statement}` };
}

/** Start message for This or that: a list of pairs. There is no hidden answer to hold back. */
export function formatThisOrThat(pairs: ReadonlyArray<readonly [string, string]>): GameValidation {
  if (pairs.length < 1 || pairs.length > 10) return { ok: false, reason: "Give between one and ten pairs." };
  const cleaned = pairs.map(([a, b]) => [cleanLine(a), cleanLine(b)] as const);
  if (cleaned.some(([a, b]) => !a || !b)) return { ok: false, reason: "Each pair needs two choices." };
  return {
    ok: true,
    value: [THIS_OR_THAT_TITLE, ...cleaned.map(([a, b], index) => `${index + 1}. ${a} or ${b}?`), "Reply with your picks, in order."].join("\n"),
  };
}

const TWO_TRUTHS_LINE = /^(\d)\) (.+)$/;
const REVEAL_LINE = /^🎲 Two truths and a lie: the lie was ([123])\) (.+)$/;
const THIS_OR_THAT_LINE = /^\d+\. (.+) or (.+)\?$/;

/**
 * Recognise a game body. Anything else returns null and is shown as plain text.
 * Returns null, never throws, for any body that doesn't match exactly.
 */
export function parseGameCard(body: string): GameCard | null {
  const lines = body.split("\n");
  const [title, ...rest] = lines;
  if (title === TWO_TRUTHS_TITLE) {
    const numbered = rest.slice(0, 3).map((line) => TWO_TRUTHS_LINE.exec(line));
    const prompt = rest[3];
    if (rest.length === 4 && numbered.every((match, index) => match && Number(match[1]) === index + 1) && prompt === "Which one is the lie? Reply with the number.") {
      return { kind: "two-truths", phase: "start", statements: [numbered[0]![2]!, numbered[1]![2]!, numbered[2]![2]!] };
    }
    return null;
  }
  if (lines.length === 1) {
    const reveal = REVEAL_LINE.exec(body);
    if (reveal) return { kind: "two-truths", phase: "reveal", lie: Number(reveal[1]) as LieNumber, statement: reveal[2]! };
    return null;
  }
  if (title === THIS_OR_THAT_TITLE) {
    const last = rest[rest.length - 1];
    if (last !== "Reply with your picks, in order.") return null;
    const picks: Array<{ a: string; b: string }> = [];
    for (const line of rest.slice(0, -1)) {
      const match = THIS_OR_THAT_LINE.exec(line);
      if (!match) return null;
      picks.push({ a: match[1]!, b: match[2]! });
    }
    return picks.length > 0 ? { kind: "this-or-that", picks } : null;
  }
  return null;
}
