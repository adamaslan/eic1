import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import type { Connection } from "@veil/core";
import { summarizeInbox, type ChatMessage } from "@veil/features";
import { InboxView } from "./messages";
import { ProfileHeader } from "./profile";

const render = (element: React.ReactNode) => renderToStaticMarkup(<MemoryRouter>{element}</MemoryRouter>);
const conn = (id: string, over: Partial<Connection> = {}) => ({
  id, handle: id, addedAt: "2026-11-01T00:00:00.000Z", nickname: null, hidden: false, lastImportAt: null, pubkey: "pk", feedUrl: null,
  syncSeq: 0, syncEtag: null, syncPending: false, syncRetry: 0, syncExhausted: false, syncStatus: "", syncDetail: "", schemaVersion: 1, ...over,
}) as Connection;
const msg = (id: string, thread: string, over: Partial<ChatMessage> = {}) => ({
  v: 1, id, threadAuthorId: thread, direction: "in", body: `hello from ${thread}`, sentAt: "2026-11-02T10:00:00.000Z", readAt: null, envelope: null, envelopeSignature: null, ...over,
}) as ChatMessage;
const now = new Date("2026-11-02T12:00:00.000Z");

describe("InboxView", () => {
  it("lists conversations newest first with previews, unread markers, and one-tap chat links", () => {
    const entries = summarizeInbox([conn("ann"), conn("bo")], [msg("a", "ann"), msg("b", "bo", { direction: "out", body: "see you", sentAt: "2026-11-02T11:00:00.000Z" })]);
    const html = render(<InboxView entries={entries} query="" onQuery={() => {}} now={now} />);
    expect(html.indexOf("You: see you")).toBeLessThan(html.indexOf("hello from ann"));
    expect(html).toContain('href="/chat/ann"');
    expect(html).toContain('aria-label="1 unread message"');
    expect(html).toContain("Messages (1 unread)");
  });

  it("filters by the search query and offers Discover when empty", () => {
    const entries = summarizeInbox([conn("ann"), conn("bo")], []);
    expect(render(<InboxView entries={entries} query="bo" onQuery={() => {}} now={now} />)).not.toContain('href="/chat/ann"><span');
    const empty = render(<InboxView entries={[]} query="" onQuery={() => {}} now={now} />);
    expect(empty).toContain('href="/discover"');
    expect(empty).toContain("Share my profile");
  });
});

describe("InboxView read failure", () => {
  it("says the messages could not load instead of showing the empty welcome", () => {
    // Static markup escapes the apostrophe as &#x27;; decode it so the copy is compared as the user reads it.
    const html = render(<InboxView entries={null} failed query="" onQuery={() => {}} now={now} />).replaceAll("&#x27;", "'");
    expect(html).toContain('role="alert"');
    expect(html).toContain("Your messages couldn't be loaded. Reload the page to try again.");
    expect(html).not.toContain("Add a friend to start chatting");
    expect(html).not.toContain("Loading…");
  });
});

describe("ProfileHeader", () => {
  it("shows counts with Edit and Share on your own profile", () => {
    const html = render(<ProfileHeader id="me" displayName="Ada" handle="ada" avatar={null} posts={3} friends={1} isOwn onShare={() => {}} onEdit={() => {}} />);
    expect(html).toContain(">3<");
    expect(html).toContain("friend<");
    expect(html).toContain(">Edit profile<");
    expect(html).toContain(">Share profile<");
  });

  it("offers Message on a friend's profile", () => {
    const html = render(<ProfileHeader id="bo" displayName="Bo" handle="bo" avatar={null} posts={0} friends={null} isOwn={false} chatTo="/chat/bo" />);
    expect(html).toContain('href="/chat/bo"');
    expect(html).toContain(">Message<");
    expect(html).not.toContain("Share profile");
  });
});
