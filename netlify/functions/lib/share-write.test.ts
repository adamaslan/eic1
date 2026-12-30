import { afterEach, expect, it, vi } from "vitest";

// Mirrors @netlify/blobs 11.1.7 Store.getConditions (dist/main.cjs): the client rejects a write
// when BOTH keys are present, even if one value is undefined. A write must carry at most one.
const setCalls: Array<Record<string, unknown>> = [];
const strictStore = {
  set: async (_key: string, _body: string, options: Record<string, unknown>) => {
    setCalls.push(options);
    if ("onlyIfMatch" in options && "onlyIfNew" in options) {
      throw new Error("The 'onlyIfMatch' and 'onlyIfNew' options are mutually exclusive.");
    }
    return { modified: true };
  },
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  vi.restoreAllMocks();
  setCalls.length = 0;
});

it("creates a share with only onlyIfNew, never both condition keys", async () => {
  vi.stubEnv("EIC_SHARE_RELAY", "on");
  vi.doMock("@netlify/blobs", () => ({ getStore: () => strictStore }));
  vi.doMock("../lib/share-core.ts", async () => {
    const actual = await vi.importActual<typeof import("../lib/share-core.ts")>("../lib/share-core.ts");
    return {
      ...actual,
      createShare: async (store: { put: (...args: unknown[]) => Promise<unknown> }) => {
        await store.put("posts/abc", "{}", {}, { onlyIfNew: true });
        return { existed: false };
      },
    };
  });
  const { default: handle } = await import("../api-share.ts");
  const response = await handle(new Request("https://eic.example/api/share", { method: "POST", body: "{}" }));
  expect(response.status).toBe(201);
  expect(setCalls).toHaveLength(1);
  expect(setCalls[0]).toMatchObject({ onlyIfNew: true });
  expect("onlyIfMatch" in setCalls[0]).toBe(false);
});

it("revokes a share with only onlyIfMatch, never both condition keys", async () => {
  vi.stubEnv("EIC_SHARE_RELAY", "on");
  vi.doMock("@netlify/blobs", () => ({ getStore: () => strictStore }));
  vi.doMock("../lib/share-core.ts", async () => {
    const actual = await vi.importActual<typeof import("../lib/share-core.ts")>("../lib/share-core.ts");
    return {
      ...actual,
      deleteShare: async (store: { put: (...args: unknown[]) => Promise<unknown> }) => {
        await store.put("posts/abc", "{}", { deletedAt: "2026-12-29T00:00:00.000Z" }, { onlyIfMatch: "etag-1" });
        return "deleted";
      },
    };
  });
  const { default: handle } = await import("../api-share.ts");
  const response = await handle(new Request("https://eic.example/api/share/abc", { method: "DELETE", headers: { "x-delete-key": "k" } }));
  expect(response.status).toBe(204);
  expect(setCalls).toHaveLength(1);
  expect(setCalls[0]).toMatchObject({ onlyIfMatch: "etag-1" });
  expect("onlyIfNew" in setCalls[0]).toBe(false);
});
