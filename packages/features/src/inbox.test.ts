import { describe, expect, it } from "vitest";
import type { Connection } from "@veil/core";
import type { ChatMessage } from "./chat";
import { chatBubbles, dayLabel, filterInbox, inboxName, inboxPreview, summarizeInbox, unreadTotal } from "./inbox";

const conn = (id: string, over: Partial<Connection> = {}): Connection => ({
  id, handle: id, addedAt: "2026-11-01T00:00:00.000Z", nickname: null, hidden: false, lastImportAt: null,
  pubkey: "pk", feedUrl: null, syncSeq: 0, syncEtag: null, syncPending: false, syncRetry: 0, syncExhausted: false,
  syncStatus: "", syncDetail: "", schemaVersion: 1, ...over,
} as Connection);

const msg = (id: string, thread: string, sentAt: string, over: Partial<ChatMessage> = {}): ChatMessage => ({
  v: 1, id, threadAuthorId: thread, direction: "in", body: `body ${id}`, sentAt, readAt: null, envelope: null, envelopeSignature: null, ...over,
} as ChatMessage);

describe("summarizeInbox", () => {
  it("orders by newest message, puts silent friends last, and counts only unread inbound", () => {
    const entries = summarizeInbox(
      [conn("ann"), conn("bo", { addedAt: "2026-11-20T00:00:00.000Z" }), conn("cy"), conn("hid", { hidden: true })],
      [
        msg("a1", "ann", "2026-11-02T10:00:00.000Z"),
        msg("a2", "ann", "2026-11-02T11:00:00.000Z", { readAt: "2026-11-02T12:00:00.000Z" }),
        msg("c1", "cy", "2026-11-05T09:00:00.000Z", { direction: "out" }),
        msg("h1", "hid", "2026-11-09T09:00:00.000Z"),
      ],
    );
    expect(entries.map((e) => e.connection.id)).toEqual(["cy", "ann", "bo"]);
    expect(entries.find((e) => e.connection.id === "ann")).toMatchObject({ unread: 1, last: { id: "a2" } });
    expect(entries.find((e) => e.connection.id === "cy")?.unread).toBe(0);
    expect(entries.find((e) => e.connection.id === "bo")?.last).toBeNull();
  });
});

describe("inbox text", () => {
  it("prefers the nickname and previews with a You: prefix and an ellipsis", () => {
    expect(inboxName(conn("ann", { nickname: "Annie" }))).toBe("Annie");
    expect(inboxName(conn("ann"))).toBe("@ann");
    expect(inboxPreview(msg("x", "ann", "2026-11-01T00:00:00.000Z", { direction: "out", body: "hi\n\nthere" }))).toBe("You: hi there");
    expect(inboxPreview(msg("x", "ann", "2026-11-01T00:00:00.000Z", { body: "a".repeat(80) }), 10)).toBe(`${"a".repeat(9)}…`);
    expect(inboxPreview(null)).toContain("say hi");
  });

  it("filters by handle or nickname and ignores a leading @", () => {
    const entries = summarizeInbox([conn("ann", { nickname: "Annie" }), conn("bo")], []);
    expect(filterInbox(entries, "@BO").map((e) => e.connection.id)).toEqual(["bo"]);
    expect(filterInbox(entries, "nni").map((e) => e.connection.id)).toEqual(["ann"]);
    expect(filterInbox(entries, "  ")).toHaveLength(2);
  });

  it("totals unread counts", () => {
    expect(unreadTotal({ a: 2, b: 3 })).toBe(5);
    expect(unreadTotal({})).toBe(0);
  });
});

describe("chatBubbles", () => {
  it("marks day starts and tight same-sender runs", () => {
    const bubbles = chatBubbles([
      msg("1", "t", "2026-11-02T10:00:00.000Z"),
      msg("2", "t", "2026-11-02T10:01:00.000Z"),
      msg("3", "t", "2026-11-02T10:02:00.000Z", { direction: "out" }),
      msg("4", "t", "2026-11-02T10:30:00.000Z", { direction: "out" }),
      msg("5", "t", "2026-11-04T10:31:00.000Z", { direction: "out" }),
    ]);
    expect(bubbles.map((b) => [b.dayStart, b.continues])).toEqual([
      [true, false], [false, true], [false, false], [false, false], [true, false],
    ]);
  });

  it("labels today and yesterday", () => {
    const now = new Date(2026, 10, 27, 15, 0);
    expect(dayLabel(new Date(2026, 10, 27, 9, 0).toISOString(), now)).toBe("Today");
    expect(dayLabel(new Date(2026, 10, 26, 23, 0).toISOString(), now)).toBe("Yesterday");
    expect(dayLabel(new Date(2026, 10, 20, 9, 0).toISOString(), now)).not.toMatch(/Today|Yesterday/);
  });
});
