/**
 * Play: daily prompts, party questions, chat openers, friend stamps and the picture maths
 * behind the photo makers. Pure logic: no I/O, no network, no stored state.
 */

/** Same prompt for everyone on the same calendar day, with nothing to download. */
export function dayIndex(now: Date): number {
  return Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000);
}

export const PHOTO_PROMPTS = [
  "Something round", "Your view right now", "The oldest thing nearby", "A tiny detail", "Something that made you smile",
  "Your shoes today", "A shadow", "Something blue", "What you are drinking", "A door you like",
  "Something soft", "The sky", "Your desk, honestly", "Something with a face that is not a face", "A favorite corner",
  "Something green and growing", "A reflection", "What is in your pocket", "Something handmade", "A good snack",
  "Something striped", "Where you sit most", "A sign with a story", "Something tiny next to something big", "The light right now",
] as const;

export const promptOfDay = (now: Date): string => PHOTO_PROMPTS[dayIndex(now) % PHOTO_PROMPTS.length]!;

export const DAY_COLORS = [
  { name: "red", hex: "#e0342b", hue: 3 },
  { name: "orange", hex: "#f08a24", hue: 30 },
  { name: "yellow", hex: "#f2cc2f", hue: 48 },
  { name: "green", hex: "#3a9d45", hue: 127 },
  { name: "blue", hex: "#2f6fd6", hue: 217 },
  { name: "purple", hex: "#8a4cc4", hue: 271 },
  { name: "pink", hex: "#e85a9b", hue: 333 },
] as const;

export const colorOfDay = (now: Date) => DAY_COLORS[dayIndex(now) % DAY_COLORS.length]!;

/** Percent of pixels whose color reads as `targetHue`. Greys, near-black and near-white never count. */
export function colorMatchPercent(rgba: ArrayLike<number>, targetHue: number, tolerance = 22): number {
  let total = 0;
  let hits = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    total += 1;
    const r = rgba[i]! / 255, g = rgba[i + 1]! / 255, b = rgba[i + 2]! / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
    const light = (max + min) / 2;
    if (delta === 0 || light < 0.12 || light > 0.9) continue;
    if (delta / (1 - Math.abs(2 * light - 1)) < 0.28) continue;
    const sector = max === r ? ((g - b) / delta + 6) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
    const gap = Math.abs(sector * 60 - targetHue);
    if (Math.min(gap, 360 - gap) <= tolerance) hits += 1;
  }
  return total === 0 ? 0 : Math.round((hits / total) * 100);
}

export const BINGO_SQUARES = [
  "A dog", "A red door", "Something round", "A plant", "Your breakfast", "A bicycle", "A funny sign", "The moon or sun", "Something yellow",
  "A cat", "A stripe", "A book", "Water", "A chair", "Something older than you", "A number", "A hat", "Your handwriting",
] as const;

/** Nine different squares. The same seed always deals the same card. */
export function bingoCard(seed: number): string[] {
  return shuffle(BINGO_SQUARES, seed).slice(0, 9);
}

/** Seeded Fisher-Yates, so a card or a memory board can be dealt again identically. */
export function shuffle<T>(values: readonly T[], seed: number): T[] {
  const out = [...values];
  let state = (seed >>> 0) || 1;
  for (let i = out.length - 1; i > 0; i -= 1) {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    const j = Math.floor((state / 2 ** 32) * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export const QUESTION_DECK = {
  silly: [
    "What food would you defend in court?", "What is your most useless talent?", "Which animal would be rudest if it could talk?",
    "What song would play when you walk into a room?", "What did you believe far too long as a kid?", "Name your boat.",
    "What is the worst haircut you have had?", "Which chore deserves to be a sport?",
  ],
  warm: [
    "What is a small thing that always cheers you up?", "Who taught you something you still use?", "What place feels like yours?",
    "What are you looking forward to?", "What was a good day you had recently?", "What would you cook for someone you like?",
    "What did you love doing at ten years old?", "What compliment do you still remember?",
  ],
  deeper: [
    "What have you changed your mind about?", "What do people often get wrong about you?", "What would you do with a free year?",
    "When did you feel proud of yourself?", "What are you learning right now?", "What do you wish you were asked more?",
    "What makes you feel looked after?", "What is something you are trying to be better at?",
  ],
} as const;

export type DeckMood = keyof typeof QUESTION_DECK;

/** Three opening lines for an empty chat. They only fill the message box; nothing is sent for you. */
export function helloOpeners(handle: string, bio: string, seed: number): string[] {
  const about = bio.trim().replace(/\s+/g, " ").slice(0, 80);
  const general = shuffle([
    ...QUESTION_DECK.warm.map((question) => `Hi @${handle}! ${question}`),
    ...QUESTION_DECK.silly.map((question) => `Important question, @${handle}: ${question}`),
  ], seed);
  const fromBio = about ? [`Hi @${handle}! Your bio says "${about}". Tell me more?`] : [];
  return [...fromBio, ...general].slice(0, 3);
}

export interface PassportInput {
  connectionId: string;
  messages: readonly { threadAuthorId: string; direction: "in" | "out" }[];
  items: readonly { authorId: string | null; likedByMe: boolean; likedBy: readonly string[] }[];
}

export interface Stamp {
  id: string;
  label: string;
  how: string;
  earned: boolean;
}

/** Stamps are worked out from what is already in the vault, so nothing new is recorded about a friend. */
export function passportStamps({ connectionId, messages, items }: PassportInput): Stamp[] {
  const thread = messages.filter((message) => message.threadAuthorId === connectionId);
  const sent = thread.filter((message) => message.direction === "out").length;
  const received = thread.length - sent;
  const theirs = items.filter((item) => item.authorId === connectionId);
  return [
    { id: "met", label: "🤝 Met", how: "Add each other", earned: true },
    { id: "hello", label: "👋 Said hello", how: "Send a message", earned: sent > 0 },
    { id: "reply", label: "💬 Heard back", how: "Get a message", earned: received > 0 },
    { id: "chatty", label: "🗣️ Chatterboxes", how: "Twenty messages together", earned: thread.length >= 20 },
    { id: "post", label: "🖼️ Show and tell", how: "Import one of their posts", earned: theirs.length > 0 },
    { id: "cheer", label: "♥ Cheerleader", how: "Like one of their posts", earned: theirs.some((item) => item.likedByMe) },
    { id: "fan", label: "⭐ Has a fan", how: "They like one of your posts", earned: items.some((item) => item.authorId === null && item.likedBy.includes(connectionId)) },
  ];
}

export interface Box { x: number; y: number; width: number; height: number }

/** The centred part of a source picture that fills a target of another shape without stretching. */
export function coverCrop(source: { width: number; height: number }, target: { width: number; height: number }): Box {
  const scale = Math.max(target.width / source.width, target.height / source.height);
  const width = target.width / scale;
  const height = target.height / scale;
  return { x: (source.width - width) / 2, y: (source.height - height) / 2, width, height };
}

/** Equal square-or-not cells laid left to right, top to bottom, with a gap around every cell. */
export function gridCells(count: number, columns: number, cell: { width: number; height: number }, gap: number): { width: number; height: number; cells: Box[] } {
  const rows = Math.ceil(count / columns);
  const cells = Array.from({ length: count }, (_, index) => ({
    x: gap + (index % columns) * (cell.width + gap),
    y: gap + Math.floor(index / columns) * (cell.height + gap),
    width: cell.width,
    height: cell.height,
  }));
  return { width: gap + columns * (cell.width + gap), height: gap + rows * (cell.height + gap), cells };
}

/** Greedy word wrap. A single word wider than the line is split rather than overflowing. */
export function wrapText(text: string, maxWidth: number, measure: (value: string) => number): string[] {
  const lines: string[] = [];
  let line = "";
  for (let word of text.split(/\s+/).filter(Boolean)) {
    const joined = line ? `${line} ${word}` : word;
    if (measure(joined) <= maxWidth) { line = joined; continue; }
    if (line) { lines.push(line); line = ""; }
    while (measure(word) > maxWidth && word.length > 1) {
      let end = word.length - 1;
      while (end > 1 && measure(word.slice(0, end)) > maxWidth) end -= 1;
      lines.push(word.slice(0, end));
      word = word.slice(end);
    }
    line = word;
  }
  if (line) lines.push(line);
  return lines;
}
