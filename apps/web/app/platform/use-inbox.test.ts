import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UnlockedVault } from "@veil/vault";

// Same hook runner as use-social.test.ts: React and the router are replaced, so the hook runs in node.
const hooks = vi.hoisted(() => {
  let state: unknown[] = [];
  let cursor = 0;
  let effects: { deps: unknown[]; cleanup?: () => void }[] = [];
  let effectCursor = 0;
  return {
    reset() { effects.forEach((e) => e.cleanup?.()); state = []; effects = []; },
    render() { cursor = 0; effectCursor = 0; },
    useState(initial: unknown) {
      const index = cursor++;
      if (!(index in state)) state[index] = typeof initial === "function" ? initial() : initial;
      return [state[index], (next: unknown) => { state[index] = typeof next === "function" ? next(state[index]) : next; }];
    },
    useEffect(effect: () => (() => void) | undefined, deps: unknown[]) {
      const index = effectCursor++;
      const previous = effects[index];
      if (previous && deps.every((dep, i) => Object.is(dep, previous.deps[i]))) return;
      previous?.cleanup?.();
      effects[index] = { deps, cleanup: effect() };
    },
    location: { pathname: "/messages" },
  };
});
vi.mock("react", () => ({ useState: hooks.useState, useEffect: hooks.useEffect }));
vi.mock("react-router", () => ({ useLocation: () => hooks.location }));
vi.mock("~/platform/relay-background", () => ({ RELAY_APPLIED_EVENT: "relay-applied" }));
vi.mock("@veil/features", async (original) => ({
  ...await original<typeof import("@veil/features")>(),
  listConnections: vi.fn(), listAllChatMessages: vi.fn(),
}));
import { listAllChatMessages, listConnections } from "@veil/features";
import { useInbox } from "./use-inbox";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
// eslint-disable-next-line react-hooks/rules-of-hooks -- test harness drives the hook through a mocked React, not a component
const render = (vault: UnlockedVault | null) => { hooks.render(); return useInbox(vault); };
const vaultA = {} as UnlockedVault;
const vaultB = {} as UnlockedVault;

beforeEach(() => {
  hooks.reset();
  vi.resetAllMocks();
  hooks.location.pathname = "/messages";
  vi.stubGlobal("window", { addEventListener: () => {}, removeEventListener: () => {} });
  vi.mocked(listConnections).mockResolvedValue([]);
  vi.mocked(listAllChatMessages).mockResolvedValue([]);
});

describe("useInbox read failures", () => {
  it("returns the entries after a good read", async () => {
    render(vaultA);
    await flush();
    expect(render(vaultA)).toEqual({ entries: [], failed: false });
  });

  it("keeps the last entries for the same vault when a later read fails", async () => {
    render(vaultA);
    await flush();
    vi.mocked(listConnections).mockRejectedValueOnce(new Error("storage unavailable"));
    hooks.location.pathname = "/chat/ann";
    render(vaultA);
    await flush();
    expect(render(vaultA)).toEqual({ entries: [], failed: false });
  });

  it("reports failed, not an empty inbox, when a read fails before any entries were loaded", async () => {
    vi.mocked(listConnections).mockRejectedValueOnce(new Error("storage unavailable"));
    render(vaultA);
    await flush();
    expect(render(vaultA)).toEqual({ entries: null, failed: true });
  });

  it("does not show another vault's entries after a switch and a failed read", async () => {
    render(vaultA);
    await flush();
    vi.mocked(listConnections).mockRejectedValueOnce(new Error("storage unavailable"));
    render(vaultB);
    await flush();
    expect(render(vaultB)).toEqual({ entries: null, failed: true });
  });
});
