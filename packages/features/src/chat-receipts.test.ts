import { describe, expect, it } from "vitest";
import { SubtleCryptoPort } from "@veil/crypto";
import { createVault, type UnlockedVault } from "@veil/vault";
import { MemoryStore } from "../../vault/src/memory-store";
import { buildShareBundle, importShareBundle } from "./sharing";
import { defaultSettings, listConnections, saveSettings, type Settings } from "./social";
import {
  applyInboundChatEnvelope,
  listChatThread,
  listOutboundChatEnvelopes,
  markSnapshotConfirmed,
  markThreadRead,
  outboundStatus,
  sendChatMessage,
  type ChatDeps,
} from "./chat";

const NOW = new Date("2026-11-20T12:00:00Z");
const open = () => createVault({ store: new MemoryStore(), crypto: new SubtleCryptoPort(), now: () => NOW }, "pass phrase 1");
const settingsFor = (authorId: string, handle: string): Settings => ({ ...defaultSettings(), authorId, handle });
let counter = 0;
const deps: ChatDeps = { newId: () => `r${counter++}`, now: () => NOW };

async function pairedVaults(): Promise<{ alice: UnlockedVault; bob: UnlockedVault }> {
  const alice = await open();
  const bob = await open();
  await saveSettings(alice, settingsFor("alice-id", "alice"));
  await saveSettings(bob, settingsFor("bob-id", "bob"));
  await importShareBundle(bob, (await buildShareBundle(alice, settingsFor("alice-id", "alice"), [], NOW)).text, { settings: settingsFor("bob-id", "bob"), newId: deps.newId, now: NOW });
  await importShareBundle(alice, (await buildShareBundle(bob, settingsFor("bob-id", "bob"), [], NOW)).text, { settings: settingsFor("alice-id", "alice"), newId: deps.newId, now: NOW });
  return { alice, bob };
}

const envelopesFor = (map: Map<string, unknown[]>, id: string) => map.get(id) ?? [];

describe("delivery receipts", () => {
  it("a new message is queued until the recipient's receipt arrives", async () => {
    const { alice, bob } = await pairedVaults();
    const aliceConn = (await listConnections(bob)).find((c) => c.id === "alice-id")!;
    const sent = await sendChatMessage(bob, aliceConn, "hi alice", deps);
    expect(outboundStatus(sent)).toBe("queued");
    // The sender's feed carries the message envelope, not the body.
    expect(envelopesFor(await listOutboundChatEnvelopes(bob), "alice-id")).toHaveLength(1);
    await applyInboundChatEnvelope(alice, sent.envelope, deps);
    // Alice's feed now carries a receipt addressed to bob.
    const aliceFeed = envelopesFor(await listOutboundChatEnvelopes(alice), "bob-id");
    expect(aliceFeed).toHaveLength(1);
    const receiptResult = await applyInboundChatEnvelope(bob, aliceFeed[0], deps);
    // A receipt is not a message, but it reports that it newly marked one delivered.
    expect(receiptResult).toEqual({ applied: false, message: null, delivered: 1 });
    const [stored] = await listChatThread(bob, "alice-id");
    expect(stored.deliveredAt).toBe(NOW.toISOString());
    expect(outboundStatus(stored)).toBe("delivered");
  });

  it("a delivered message is pruned from the sender's next feed", async () => {
    const { alice, bob } = await pairedVaults();
    const aliceConn = (await listConnections(bob)).find((c) => c.id === "alice-id")!;
    const sent = await sendChatMessage(bob, aliceConn, "prune me", deps);
    await applyInboundChatEnvelope(alice, sent.envelope, deps);
    await applyInboundChatEnvelope(bob, envelopesFor(await listOutboundChatEnvelopes(alice), "bob-id")[0], deps);
    expect(envelopesFor(await listOutboundChatEnvelopes(bob), "alice-id")).toHaveLength(0);
  });

  it("re-applying the same receipt is idempotent", async () => {
    const { alice, bob } = await pairedVaults();
    const aliceConn = (await listConnections(bob)).find((c) => c.id === "alice-id")!;
    const sent = await sendChatMessage(bob, aliceConn, "twice", deps);
    await applyInboundChatEnvelope(alice, sent.envelope, deps);
    const receipt = envelopesFor(await listOutboundChatEnvelopes(alice), "bob-id")[0];
    await applyInboundChatEnvelope(bob, receipt, deps);
    // The repeat marks nothing new, so a view has nothing to repaint.
    await expect(applyInboundChatEnvelope(bob, receipt, deps)).resolves.toEqual({ applied: false, message: null, delivered: 0 });
    expect(await listChatThread(bob, "alice-id")).toHaveLength(1);
  });

  it("a receipt only marks messages the recipient actually saved", async () => {
    const { alice, bob } = await pairedVaults();
    const aliceConn = (await listConnections(bob)).find((c) => c.id === "alice-id")!;
    const saved = await sendChatMessage(bob, aliceConn, "saved", deps);
    const unsaved = await sendChatMessage(bob, aliceConn, "not yet received", deps);
    await applyInboundChatEnvelope(alice, saved.envelope, deps);
    await applyInboundChatEnvelope(bob, envelopesFor(await listOutboundChatEnvelopes(alice), "bob-id")[0], deps);
    const thread = await listChatThread(bob, "alice-id");
    expect(thread.find((m) => m.id === saved.id)?.deliveredAt).toBeTruthy();
    expect(thread.find((m) => m.id === unsaved.id)?.deliveredAt).toBeFalsy();
  });

  it("rejects a status request for an inbound message", async () => {
    const { alice, bob } = await pairedVaults();
    const aliceConn = (await listConnections(bob)).find((c) => c.id === "alice-id")!;
    const sent = await sendChatMessage(bob, aliceConn, "x", deps);
    const inbound = (await applyInboundChatEnvelope(alice, sent.envelope, deps)).message!;
    expect(() => outboundStatus(inbound)).toThrow("Only sent messages");
  });
});

// Wraps a vault so the first listJson made by the call under test is followed by `during`, which runs after the
// read returned its (now stale) rows. Models another writer landing between a read and its write.
function interleave(real: UnlockedVault, during: () => Promise<unknown>): UnlockedVault {
  let armed = true;
  return new Proxy(real, {
    get(target, prop) {
      if (prop === "listJson") {
        return async (...args: unknown[]) => {
          const rows = await (target.listJson as (...a: unknown[]) => Promise<unknown[]>).apply(target, args);
          if (armed) { armed = false; await during(); }
          return rows;
        };
      }
      const value = Reflect.get(target, prop);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

describe("overlapping chat record writes keep each other's fields", () => {
  it("a receipt landing during a snapshot confirmation keeps both acceptedAt and deliveredAt", async () => {
    const { alice, bob } = await pairedVaults();
    const aliceConn = (await listConnections(bob)).find((c) => c.id === "alice-id")!;
    const sent = await sendChatMessage(bob, aliceConn, "hi alice", deps);
    const signature = (sent.envelope as { signature: string }).signature;
    await applyInboundChatEnvelope(alice, sent.envelope, deps);
    const receipt = (await listOutboundChatEnvelopes(alice)).get("bob-id")![0];
    const wrapped = interleave(bob, async () => { await applyInboundChatEnvelope(bob, receipt, deps); });
    await markSnapshotConfirmed(wrapped, { outbound: [signature], receipted: [] }, NOW.toISOString());
    const [stored] = await listChatThread(bob, "alice-id");
    expect(stored.acceptedAt).toBeTruthy();
    expect(stored.deliveredAt).toBeTruthy();
  });

  it("a read landing during a snapshot confirmation keeps both readAt and receiptPublishedAt", async () => {
    const { alice, bob } = await pairedVaults();
    const bobConn = (await listConnections(alice)).find((c) => c.id === "bob-id")!;
    const fromAlice = await sendChatMessage(alice, bobConn, "hi bob", deps);
    await applyInboundChatEnvelope(bob, fromAlice.envelope, deps);
    const inboundSig = (fromAlice.envelope as { signature: string }).signature;
    const wrapped = interleave(bob, async () => { await markThreadRead(bob, "alice-id", new Date("2026-11-20T12:05:00Z")); });
    await markSnapshotConfirmed(wrapped, { outbound: [], receipted: [inboundSig] }, NOW.toISOString());
    const [stored] = await listChatThread(bob, "alice-id");
    expect(stored.receiptPublishedAt).toBeTruthy();
    expect(stored.readAt).not.toBeNull();
  });

  it("a confirmation landing during markThreadRead keeps both readAt and receiptPublishedAt", async () => {
    const { alice, bob } = await pairedVaults();
    const bobConn = (await listConnections(alice)).find((c) => c.id === "bob-id")!;
    const fromAlice = await sendChatMessage(alice, bobConn, "hi bob", deps);
    await applyInboundChatEnvelope(bob, fromAlice.envelope, deps);
    const inboundSig = (fromAlice.envelope as { signature: string }).signature;
    const wrapped = interleave(bob, async () => { await markSnapshotConfirmed(bob, { outbound: [], receipted: [inboundSig] }, NOW.toISOString()); });
    expect(await markThreadRead(wrapped, "alice-id", new Date("2026-11-20T12:05:00Z"))).toBe(1);
    const [stored] = await listChatThread(bob, "alice-id");
    expect(stored.readAt).not.toBeNull();
    expect(stored.receiptPublishedAt).toBeTruthy();
  });
});
