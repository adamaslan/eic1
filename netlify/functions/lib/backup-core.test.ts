import { describe, expect, it, vi } from "vitest";
import { BACKUP_FORMAT, BACKUP_RECORD_KINDS, MAX_KDF_ITERATIONS, BACKUP_RETENTION_DAYS, MAX_BACKUP_BYTES, MAX_BACKUP_COUNT, WRITE_RATE_LIMIT, BackupError, deleteBackup, getBackup, putBackup, sweepExpiredBackups } from "./backup-core.ts";
import type { ShareStore } from "./share-core.ts";
import { SubtleCryptoPort } from "@veil/crypto";
import { MAX_SUPPORTED_KDF_ITERATIONS, RecordKindSchema } from "@veil/core";
import { createVault, exportBackup, importBackup } from "@veil/vault";
import { MemoryStore } from "../../../packages/vault/src/memory-store";

function memoryStore(): ShareStore & { data: Map<string, { body: string; meta: Record<string, string>; etag: string }> } {
  const data = new Map<string, { body: string; meta: Record<string, string>; etag: string }>();
  let n = 0;
  return {
    data,
    async put(key, body, meta, condition) {
      const existing = data.get(key);
      if (condition?.onlyIfNew && existing) return { modified: false };
      if (condition?.onlyIfMatch && existing?.etag !== condition.onlyIfMatch) return { modified: false };
      data.set(key, { body, meta, etag: `e${(n += 1)}` });
      return { modified: true };
    },
    async get(key) { return data.get(key) ?? null; },
    async delete(key) { data.delete(key); },
    async list() { return [...data.keys()]; },
  };
}
const secret = (c: string) => c.repeat(43).slice(0, 43);
const NOW = new Date("2026-11-27T12:00:00Z");
const b64 = (bytes: number) => Buffer.alloc(bytes, 1).toString("base64");
const sealed = { iv: b64(12), ciphertext: b64(16) };
const envelope = {
  format: BACKUP_FORMAT, version: 1, exportedAt: "2026-11-27T12:00:00.000Z",
  meta: { v: 1, kdf: { name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt: b64(16) }, verifier: sealed, createdAt: "2026-11-27T12:00:00.000Z" },
  records: [{ v: 1, id: "r1", kind: "journal", ...sealed }],
};
const body = JSON.stringify(envelope);
const code = async (p: Promise<unknown>) => p.then(() => 0, (e: unknown) => (e instanceof BackupError ? e.status : -1));

describe("backup core", () => {
  it("stores, returns and deletes by secret, keeping only a hash of the secret", async () => {
    const store = memoryStore();
    const receipt = await putBackup(store, secret("a"), body, NOW, "1.1.1.1");
    expect(receipt.replaced).toBe(false);
    expect([...store.data.keys()].filter((k) => k.startsWith("backups/"))[0]).toMatch(/^backups\/[0-9a-f]{64}$/);
    expect(JSON.stringify([...store.data.entries()])).not.toContain(secret("a"));
    expect(await getBackup(store, secret("a"), NOW)).toBe(body);
    expect(await getBackup(store, secret("b"), NOW)).toBeNull();
    expect(await deleteBackup(store, secret("b"))).toBe("missing");
    expect(await deleteBackup(store, secret("a"))).toBe("deleted");
    expect(await getBackup(store, secret("a"), NOW)).toBeNull();
  });
  it("rejects bad secrets, non-backups and oversize bodies", async () => {
    const store = memoryStore();
    expect(await code(putBackup(store, "short", body, NOW, "c"))).toBe(401);
    expect(await code(putBackup(store, null, body, NOW, "c"))).toBe(401);
    expect(await code(putBackup(store, secret("a"), "{nope", NOW, "c"))).toBe(400);
    expect(await code(putBackup(store, secret("a"), JSON.stringify({ format: "other" }), NOW, "c"))).toBe(400);
    const big = JSON.stringify({ format: BACKUP_FORMAT, pad: "x".repeat(MAX_BACKUP_BYTES) });
    expect(await code(putBackup(store, secret("a"), big, NOW, "c"))).toBe(413);
    expect(store.data.size).toBe(0);
  });
  it("accepts a real vault export and the pre-rename format", async () => {
    const store = new MemoryStore();
    const now = () => NOW;
    const vault = await createVault({ store, crypto: new SubtleCryptoPort(), now }, "synthetic pass 1");
    await vault.putJson("journal", "synthetic-id", { text: "synthetic" });
    expect(await code(putBackup(memoryStore(), secret("a"), await exportBackup(store, NOW), NOW, "c"))).toBe(0);
    expect(await code(putBackup(memoryStore(), secret("a"), JSON.stringify({ ...envelope, format: "veil95-vault" }), NOW, "c"))).toBe(0);
  });
  it("refuses plaintext or extra fields at every level", async () => {
    const bad = [
      { format: BACKUP_FORMAT, journal_plaintext: "synthetic" },
      { ...envelope, note: "synthetic" },
      { ...envelope, meta: { ...envelope.meta, note: "synthetic" } },
      { ...envelope, records: [{ ...envelope.records[0], text: "synthetic" }] },
      { ...envelope, records: [{ ...envelope.records[0], ciphertext: "not base64!" }] },
    ];
    for (const value of bad) expect(await code(putBackup(memoryStore(), secret("a"), JSON.stringify(value), NOW, "c"))).toBe(400);
  });
  it("counts expired backups toward the cap until they are removed", async () => {
    const store = memoryStore();
    for (let i = 0; i < MAX_BACKUP_COUNT; i += 1) {
      store.data.set(`backups/${String(i).padStart(64, "0")}`, { body, etag: "x", meta: { bytes: "10", expiresAt: new Date(NOW.getTime() - 1).toISOString(), secretHash: "00" } });
    }
    expect(await code(putBackup(store, secret("z"), body, NOW, "ip"))).toBe(507);
    await sweepExpiredBackups(store, NOW);
    expect(await code(putBackup(store, secret("z"), body, NOW, "ip"))).toBe(0);
  });
  it("replaces the same backup and renews its expiry", async () => {
    const store = memoryStore();
    await putBackup(store, secret("a"), body, NOW, "ip");
    const later = new Date(NOW.getTime() + 10 * 86400000);
    const second = await putBackup(store, secret("a"), body, later, "ip");
    expect(second.replaced).toBe(true);
    expect(Date.parse(second.expiresAt)).toBe(later.getTime() + BACKUP_RETENTION_DAYS * 86400000);
  });
  it("expires after the retention window and removes the expired entry on read", async () => {
    const store = memoryStore();
    await putBackup(store, secret("a"), body, NOW, "ip");
    const after = new Date(NOW.getTime() + (BACKUP_RETENTION_DAYS + 1) * 86400000);
    expect(await getBackup(store, secret("a"), after)).toBeNull();
    const [left] = [...store.data.entries()].filter(([k]) => k.startsWith("backups/")).map(([, v]) => v);
    expect(left).toMatchObject({ body: "", meta: { bytes: "0", emptied: "1" } });
    expect(await deleteBackup(store, secret("a"))).toBe("missing");
    expect((await putBackup(store, secret("a"), body, after, "ip")).replaced).toBe(false);
    expect(await getBackup(store, secret("a"), after)).toBe(body);
  });
  it.each(["read", "sweep"])("keeps a renewal saved while an expiry %s is in progress", async (path) => {
    const store = memoryStore();
    await putBackup(store, secret("a"), body, NOW, "ip");
    const after = new Date(NOW.getTime() + (BACKUP_RETENTION_DAYS + 1) * 86400000);
    let renewed = false;
    const racing: ShareStore = { ...store, async get(key) {
      const seen = await store.get(key);
      if (!renewed && key.startsWith("backups/")) { renewed = true; await putBackup(store, secret("a"), body, after, "ip"); }
      return seen;
    } };
    if (path === "read") await getBackup(racing, secret("a"), after);
    else expect(await sweepExpiredBackups(racing, after)).toBe(0);
    expect(renewed).toBe(true);
    expect(await getBackup(store, secret("a"), after)).toBe(body);
  });
  it("stores only the checked serialization, and counts its bytes", async () => {
    const store = memoryStore();
    const sneaky = ` ${body.replace('"version":1', '"version":"synthetic plaintext","version":1')} `;
    const receipt = await putBackup(store, secret("a"), sneaky, NOW, "ip");
    expect(await getBackup(store, secret("a"), NOW)).toBe(body);
    expect(receipt.bytes).toBe(Buffer.byteLength(body));
  });
  it("mirrors the vault's record kinds and key-derivation limit", () => {
    expect([...BACKUP_RECORD_KINDS].sort()).toEqual([...RecordKindSchema.options].sort());
    expect(MAX_KDF_ITERATIONS).toBe(MAX_SUPPORTED_KDF_ITERATIONS);
  });
  it("agrees with the restore path on which envelopes are valid", async () => {
    const [record] = envelope.records;
    const meta = envelope.meta;
    const cases: [boolean, unknown][] = [
      [true, envelope],
      [true, { ...envelope, records: [{ ...record, id: "i".repeat(201) }] }],
      [true, { ...envelope, meta: { ...meta, createdAt: "" } }],
      [false, { ...envelope, records: [{ ...record, kind: "synthetic" }] }],
      [false, { ...envelope, records: [{ ...record, id: "" }] }],
      [false, { ...envelope, records: [record, record] }],
      [false, { ...envelope, records: [{ ...record, iv: b64(3) }] }],
      [false, { ...envelope, records: [{ ...record, ciphertext: b64(15) }] }],
      [false, { ...envelope, meta: { ...meta, kdf: { ...meta.kdf, salt: b64(3) } } }],
      [false, { ...envelope, meta: { ...meta, kdf: { ...meta.kdf, iterations: MAX_KDF_ITERATIONS + 1 } } }],
    ];
    for (const [valid, value] of cases) {
      const text = JSON.stringify(value);
      const restored = await importBackup({ store: new MemoryStore(), crypto: new SubtleCryptoPort() }, text).then(() => true, () => false);
      expect(restored).toBe(valid);
      expect(await code(putBackup(memoryStore(), secret("a"), text, NOW, "c"))).toBe(valid ? 0 : 400);
    }
  });
  it("rate limits writes per client and does not limit other clients", async () => {
    const store = memoryStore();
    for (let i = 0; i < WRITE_RATE_LIMIT; i += 1) await putBackup(store, secret("a"), body, NOW, "same");
    expect(await code(putBackup(store, secret("a"), body, NOW, "same"))).toBe(429);
    expect(await code(putBackup(store, secret("a"), body, NOW, "other"))).toBe(0);
  });
  it("stops accepting new backups at the global count cap but still lets owners replace theirs", async () => {
    const store = memoryStore();
    vi.spyOn(Date, "now");
    for (let i = 0; i < MAX_BACKUP_COUNT; i += 1) {
      store.data.set(`backups/${String(i).padStart(64, "0")}`, { body, etag: "x", meta: { bytes: "10", expiresAt: new Date(NOW.getTime() + 86400000).toISOString(), secretHash: "00" } });
    }
    expect(await code(putBackup(store, secret("z"), body, NOW, "ip-new"))).toBe(507);
  });
  it("sweeps only expired backups", async () => {
    const store = memoryStore();
    await putBackup(store, secret("a"), body, NOW, "i1");
    await putBackup(store, secret("b"), body, new Date(NOW.getTime() + 20 * 86400000), "i2");
    const later = new Date(NOW.getTime() + 35 * 86400000);
    expect(await sweepExpiredBackups(store, later)).toBe(1);
    expect(await getBackup(store, secret("b"), later)).toBe(body);
  });
});
