import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { RESERVED_USERNAMES, ROUTE_RESERVED_USERNAMES, socialBackendEnabled } from "./reserved-usernames";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const routesSource = readFileSync(`${root}apps/web/app/routes.ts`, "utf8");
const migrationSource = readFileSync(`${root}supabase/migrations/20261224000000_social_backend.sql`, "utf8");

/** First path segment of every static route, e.g. route("chat/:authorId") -> "chat". */
function routeFirstSegments(source: string): string[] {
  const paths = [...source.matchAll(/route\(\s*(['"])(.*?)\1/g)].map((m) => m[2]);
  return paths
    .map((p) => p.split("/")[0])
    .filter((s) => s && !s.startsWith(":") && s !== "*");
}

function seededNames(sql: string): string[] {
  const activeSql = sql.replace(/\/\*[\s\S]*?\*\//g, "").replace(/--.*$/gm, "");
  const block = activeSql.match(/insert into private\.reserved_usernames \(name\) values\s*\(([\s\S]*?)\);/);
  if (!block) return [];
  return [...block[1].matchAll(/'([^']*)'/g)].map((m) => m[1]).sort();
}

describe("reserved usernames", () => {
  it("reserves every static route, so a new page cannot be taken as a username", () => {
    const missing = routeFirstSegments(routesSource).filter((s) => !RESERVED_USERNAMES.includes(s));
    expect(missing).toEqual([]);
  });

  it("keeps the hand-written route list in step with routes.ts", () => {
    const derived = [...new Set(routeFirstSegments(routesSource))].sort();
    const listed = [...ROUTE_RESERVED_USERNAMES].sort();
    expect(listed).toEqual(derived);
  });

  it("recognizes single-quoted route paths too", () => {
    expect(routeFirstSegments("route('gallery', 'routes/gallery.tsx')")).toEqual(["gallery"]);
  });

  it("the migration seeds exactly the reserved list", () => {
    expect(seededNames(migrationSource)).toEqual([...RESERVED_USERNAMES].sort());
  });

  it("ignores commented-out seed values", () => {
    expect(seededNames("insert into private.reserved_usernames (name) values\n  -- ('admin'),\n  ('gallery');"))
      .toEqual(["gallery"]);
    expect(seededNames("insert into private.reserved_usernames (name) values ('gallery'), -- ('admin')\n ('vault');"))
      .toEqual(["gallery", "vault"]);
  });
});

describe("social backend flag", () => {
  it("is off unless explicitly set to on", () => {
    expect(socialBackendEnabled({})).toBe(false);
    expect(socialBackendEnabled({ VITE_EIC_SOCIAL_BACKEND: "off" })).toBe(false);
    expect(socialBackendEnabled({ VITE_EIC_SOCIAL_BACKEND: "true" })).toBe(false);
    expect(socialBackendEnabled({ VITE_EIC_SOCIAL_BACKEND: "on" })).toBe(true);
  });
});

describe("disabled social client", () => {
  it("rejects every call with social_backend_disabled, so nothing reaches the network", async () => {
    const { disabledSocialClient, SocialError } = await import("./index");
    await expect(disabledSocialClient.account.me()).rejects.toMatchObject({ code: "social_backend_disabled" });
    await expect(disabledSocialClient.friends.list()).rejects.toBeInstanceOf(SocialError);
    await expect(disabledSocialClient.messages.since(null)).rejects.toBeInstanceOf(SocialError);
    await expect(disabledSocialClient.vault.getRecords([])).rejects.toBeInstanceOf(SocialError);
    expect(disabledSocialClient.messages.onHint(() => undefined)).toBeTypeOf("function");
  });
});
