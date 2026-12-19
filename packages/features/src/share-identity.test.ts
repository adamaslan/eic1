import { expect, it } from "vitest";
import { SubtleCryptoPort } from "@veil/crypto";
import { createVault } from "@veil/vault";
import { MemoryStore } from "../../vault/src/memory-store";
import { loadOrCreateShareIdentity } from "./sharing";

it("gives concurrent first callers the one identity that was saved", async () => {
  const vault = await createVault({ store: new MemoryStore(), crypto: new SubtleCryptoPort(), now: () => new Date() }, "pass phrase 1");
  const [first, second] = await Promise.all([loadOrCreateShareIdentity(vault), loadOrCreateShareIdentity(vault)]);
  const saved = await loadOrCreateShareIdentity(vault);
  expect(first.publicKey).toEqual(saved.publicKey);
  expect(second.publicKey).toEqual(saved.publicKey);
});
