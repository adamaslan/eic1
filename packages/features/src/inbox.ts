import type { Connection } from "@veil/core";
import type { ChatMessage } from "./chat";

// Instagram-style Direct inbox: one row per friend, newest conversation first. Pure: the
// route reads the vault once (every chat record + every connection) and hands both here.

export interface InboxEntry {
  connection: Connection;
  /** Newest message in the thread, either direction; null when nobody has written yet. */
  last: ChatMessage | null;
  unread: number;
  /** What the row sorts by: the newest message, or when the friend was added. */
  activityAt: string;
}

/** Display name the way the rest of the app shows it: nickname first, handle as fallback. */
export function inboxName(connection: Pick<Connection, "nickname" | "handle">): string {
  return connection.nickname?.trim() || `@${connection.handle}`;
}

/** One-line message preview. "You: " marks outgoing, whitespace collapses, long text ends in an ellipsis. */
export function inboxPreview(message: ChatMessage | null, max = 60): string {
  if (!message) return "Tap to say hi 👋";
  const flat = message.body.replace(/\s+/g, " ").trim();
  const body = flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
  return message.direction === "out" ? `You: ${body}` : body;
}

/**
 * Hidden connections stay out of the inbox (hiding is the existing "mute" gesture). Rows
 * with messages sort by their newest message; friends without one follow, newest added first.
 */
export function summarizeInbox(connections: Connection[], messages: ChatMessage[]): InboxEntry[] {
  const latest = new Map<string, ChatMessage>();
  const unread = new Map<string, number>();
  for (const m of messages) {
    const current = latest.get(m.threadAuthorId);
    if (!current || m.sentAt > current.sentAt || (m.sentAt === current.sentAt && m.id > current.id)) latest.set(m.threadAuthorId, m);
    if (m.direction === "in" && m.readAt === null) unread.set(m.threadAuthorId, (unread.get(m.threadAuthorId) ?? 0) + 1);
  }
  const entries = connections
    .filter((c) => !c.hidden)
    .map((connection): InboxEntry => {
      const last = latest.get(connection.id) ?? null;
      return { connection, last, unread: unread.get(connection.id) ?? 0, activityAt: last?.sentAt ?? connection.addedAt };
    });
  return entries.sort((a, b) => {
    if ((a.last === null) !== (b.last === null)) return a.last === null ? 1 : -1;
    return a.activityAt === b.activityAt ? a.connection.id.localeCompare(b.connection.id) : b.activityAt.localeCompare(a.activityAt);
  });
}

/** Search box filter: matches nickname or handle, case-insensitive, ignoring a leading @. */
export function filterInbox(entries: InboxEntry[], query: string): InboxEntry[] {
  const q = query.trim().replace(/^@/, "").toLowerCase();
  if (!q) return entries;
  return entries.filter(({ connection }) =>
    connection.handle.toLowerCase().includes(q) || (connection.nickname ?? "").toLowerCase().includes(q));
}

export function unreadTotal(counts: Record<string, number>): number {
  return Object.values(counts).reduce((sum, n) => sum + n, 0);
}

export interface ChatBubble {
  message: ChatMessage;
  /** First message of a calendar day (local time): render a day divider above it. */
  dayStart: boolean;
  /** Same sender as the previous message within five minutes: render as a tight run. */
  continues: boolean;
}

const RUN_GAP_MS = 5 * 60_000;

/** Groups an ordered thread into bubbles the way Direct does: day dividers and tight same-sender runs. */
export function chatBubbles(messages: ChatMessage[]): ChatBubble[] {
  return messages.map((message, index) => {
    const prev = index > 0 ? messages[index - 1] : null;
    const day = new Date(message.sentAt).toDateString();
    const dayStart = !prev || new Date(prev.sentAt).toDateString() !== day;
    const continues = !!prev && !dayStart && prev.direction === message.direction
      && new Date(message.sentAt).getTime() - new Date(prev.sentAt).getTime() < RUN_GAP_MS;
    return { message, dayStart, continues };
  });
}

/** "Today", "Yesterday", or a short date: the label on a day divider. */
export function dayLabel(sentAt: string, now: Date): string {
  const day = new Date(sentAt);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const that = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const diff = Math.round((today.getTime() - that.getTime()) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return day.toLocaleDateString([], { month: "short", day: "numeric", year: day.getFullYear() === now.getFullYear() ? undefined : "numeric" });
}
