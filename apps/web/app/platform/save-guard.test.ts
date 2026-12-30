import { describe, expect, it } from "vitest";
import type { UnlockedVault } from "@veil/vault";
import { createSaveGuard, guardVaultWrites } from "./save-guard";

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

/** True when leaving now would show the browser's prompt. */
const asks = (target: EventTarget) => !target.dispatchEvent(new Event("beforeunload", { cancelable: true }));

function setup() {
  const target = new EventTarget();
  return { target, guard: createSaveGuard(() => target as unknown as Window) };
}

describe("save guard", () => {
  it("asks only while a save is running", async () => {
    const { target, guard } = setup();
    const save = deferred();
    expect(asks(target)).toBe(false);
    const running = guard(() => save.promise);
    expect(asks(target)).toBe(true);
    save.resolve();
    await running;
    expect(asks(target)).toBe(false);
  });

  it("keeps asking until the last overlapping save lands", async () => {
    const { target, guard } = setup();
    const first = deferred();
    const second = deferred();
    const runs = [guard(() => first.promise), guard(() => second.promise)];
    first.resolve();
    await runs[0];
    expect(asks(target)).toBe(true);
    second.resolve();
    await runs[1];
    expect(asks(target)).toBe(false);
  });

  it("stops asking after a failed save and passes the error on", async () => {
    const { target, guard } = setup();
    await expect(guard(() => Promise.reject(new Error("disk full")))).rejects.toThrow("disk full");
    await expect(guard(() => { throw new Error("locked"); })).rejects.toThrow("locked");
    expect(asks(target)).toBe(false);
  });

  it("covers every vault write with its arguments, and leaves reads and lock alone", async () => {
    const { target, guard } = setup();
    const calls: { name: string; args: unknown[]; asked: boolean }[] = [];
    const names = ["sealRecord", "sealItem", "putRecords", "deleteRecords", "putItem", "putJson", "putJsonIfUnchanged", "wipe",
      "getRecord", "getItem", "listItems", "getJson", "listJson", "lock"] as const;
    const vault = Object.fromEntries(names.map((name) => [name, (...args: unknown[]) => {
      calls.push({ name, args, asked: asks(target) });
      return Promise.resolve(name);
    }])) as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;
    const guarded = guardVaultWrites(vault as unknown as UnlockedVault, guard) as unknown as typeof vault;
    for (const name of names) {
      const args = [1, 2, 3, 4].slice(0, name === "putJsonIfUnchanged" ? 4 : name === "putJson" ? 3 : name === "sealRecord" ? 2 : name === "wipe" ? 0 : 1);
      expect(await guarded[name]!(...args)).toBe(name);
      expect(calls.at(-1)).toEqual({ name, args, asked: names.indexOf(name) < 8 });
    }
  });
});
