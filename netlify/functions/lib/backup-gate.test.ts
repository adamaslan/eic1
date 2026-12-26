import { afterEach, describe, expect, it, vi } from "vitest";

// While EIC_BACKUP_SYNC is unset the function must answer 404 and never resolve the blob client.
vi.mock("@netlify/blobs", () => {
  throw new Error("@netlify/blobs is not installed in this environment");
});

import apiBackup from "../api-backup.ts";

describe("gated backup function with the blob client unresolvable", () => {
  it.each(["GET", "PUT", "DELETE"])("%s /api/backup answers 404 while OFF", async (method) => {
    const res = await apiBackup(new Request("https://test.local/api/backup", { method, body: method === "PUT" ? "{}" : undefined }));
    expect(res.status).toBe(404);
  });
});

describe("enabled backup function with the real blob client", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });
  it("sends one write condition at a time, so uploads are accepted", async () => {
    vi.stubEnv("EIC_BACKUP_SYNC", "on");
    vi.resetModules();
    const writes: Headers[] = [];
    // Empty store: reads miss, listing is empty, conditional writes succeed.
    const fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      if (init?.method?.toUpperCase() === "PUT") {
        writes.push(new Headers(init.headers));
        return new Response(null, { status: 200, headers: { etag: '"synthetic"' } });
      }
      return new URL(String(input)).pathname.endsWith("encrypted-backups") ? Response.json({ blobs: [], directories: [] }) : new Response(null, { status: 404 });
    };
    vi.doMock("@netlify/blobs", async () => {
      const actual = await vi.importActual<typeof import("@netlify/blobs")>("@netlify/blobs");
      return { getStore: () => actual.getStore({ name: "encrypted-backups", siteID: "synthetic", token: "synthetic", edgeURL: "https://blobs.test.local", uncachedEdgeURL: "https://blobs.test.local", consistency: "strong", fetch }) };
    });
    const { default: handle } = await import("../api-backup.ts");
    const bytes = (n: number) => Buffer.alloc(n, 1).toString("base64");
    const sealed = { iv: bytes(12), ciphertext: bytes(16) };
    const body = JSON.stringify({
      format: "eic-vault", version: 1, exportedAt: "2026-11-27T12:00:00.000Z", records: [],
      meta: { v: 1, kdf: { name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt: bytes(16) }, verifier: sealed, createdAt: "2026-11-27T12:00:00.000Z" },
    });
    const res = await handle(new Request("https://test.local/api/backup", { method: "PUT", headers: { "x-backup-secret": "a".repeat(43) }, body }));
    expect(res.status).toBe(200);
    expect(writes.map((h) => h.get("if-none-match"))).toEqual(["*", "*"]);
  });
});
