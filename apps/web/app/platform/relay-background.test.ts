import { describe, expect, it } from "vitest";
import { createRelayAppliedAnnouncer, relayPolicy, relayFeedConnections, RELAY_APPLIED_EVENT } from "./relay-background";

const ENDPOINT = "https://relay.example";
const conn = (id: string, feedUrl: string | null, pubkey: string | null = "pk") => ({ id, feedUrl, pubkey }) as never;

describe("background relay selection", () => {
  it("only pulls friends whose feed lives on this relay, with a verified key", () => {
    const picked = relayFeedConnections([
      conn("on-relay", `${ENDPOINT}/feeds/abc`),
      conn("legacy-file", "https://other.example/feeds/abc"),
      conn("no-key", `${ENDPOINT}/feeds/abc`, null),
      conn("no-feed", null),
    ], ENDPOINT);
    expect(picked.map((c) => c.id)).toEqual(["on-relay"]);
  });

  it("never treats unknown as Wi-Fi: small data only, reported cellular needs the owner's opt-in", () => {
    expect(relayPolicy("wifi", false)).toEqual({ allowed: true, budgetBytes: null });
    expect(relayPolicy("unknown", false)).toEqual({ allowed: true, budgetBytes: 64 * 1024 });
    expect(relayPolicy("cellular", false).allowed).toBe(false);
    expect(relayPolicy("cellular", true)).toEqual({ allowed: true, budgetBytes: 1024 * 1024 });
    expect(relayPolicy("unknown", true)).toEqual({ allowed: true, budgetBytes: 1024 * 1024 });
  });
});

// Fake same-origin channel bus: a post reaches every other open channel with the same name, never the sender.
function fakeBus() {
  const open = new Set<{ postMessage(m: unknown): void; close(): void; onmessage: ((e: { data: unknown }) => void) | null }>();
  let posts = 0;
  const make = () => {
    const channel = {
      onmessage: null as ((e: { data: unknown }) => void) | null,
      postMessage(message: unknown) { posts += 1; for (const other of open) if (other !== channel) other.onmessage?.({ data: message }); },
      close() { open.delete(channel); },
    };
    open.add(channel);
    return channel;
  };
  return { make, posts: () => posts };
}
function countingTarget() {
  const target = new EventTarget();
  let fired = 0;
  target.addEventListener(RELAY_APPLIED_EVENT, () => { fired += 1; });
  return { target, fired: () => fired };
}

describe("relay applied announcer across tabs", () => {
  it("announcing reaches this tab once and the other tab exactly once", () => {
    const bus = fakeBus();
    const a = countingTarget(); const b = countingTarget();
    const tabA = createRelayAppliedAnnouncer({ target: a.target, open: () => bus.make() });
    createRelayAppliedAnnouncer({ target: b.target, open: () => bus.make() });
    tabA.announce();
    expect(a.fired()).toBe(1);
    expect(b.fired()).toBe(1);
  });

  it("a received post is not posted again, so there is no echo loop", () => {
    const bus = fakeBus();
    const a = countingTarget(); const b = countingTarget();
    const tabA = createRelayAppliedAnnouncer({ target: a.target, open: () => bus.make() });
    createRelayAppliedAnnouncer({ target: b.target, open: () => bus.make() });
    tabA.announce();
    expect(bus.posts()).toBe(1);
    expect(a.fired()).toBe(1);
  });

  it("without BroadcastChannel it still fires the local event", () => {
    const a = countingTarget();
    const tabA = createRelayAppliedAnnouncer({ target: a.target, open: () => null });
    expect(() => tabA.announce()).not.toThrow();
    expect(a.fired()).toBe(1);
  });

  it("a pass that finishes after its layout unmounted still reaches this tab and the others", () => {
    const bus = fakeBus();
    const a = countingTarget(); const b = countingTarget();
    const tabA = createRelayAppliedAnnouncer({ target: a.target, open: () => bus.make() });
    createRelayAppliedAnnouncer({ target: b.target, open: () => bus.make() });
    tabA.close();
    tabA.announce();
    expect(a.fired()).toBe(1);
    expect(b.fired()).toBe(1);
  });

  it("after close a post from another tab fires nothing here", () => {
    const bus = fakeBus();
    const a = countingTarget(); const b = countingTarget();
    const tabA = createRelayAppliedAnnouncer({ target: a.target, open: () => bus.make() });
    const tabB = createRelayAppliedAnnouncer({ target: b.target, open: () => bus.make() });
    tabA.close();
    tabB.announce();
    expect(a.fired()).toBe(0);
  });
});
