import type { UnlockedVault } from "@veil/vault";

type LeaveTarget = Pick<Window, "addEventListener" | "removeEventListener">;

const browserWindow = (): LeaveTarget | null => (typeof window === "undefined" ? null : window);

/**
 * Asks before the page is closed, reloaded or left while a save is still running. Encrypting and
 * writing are asynchronous, and the browser drops both when the document goes away, so leaving
 * early loses the save with no error. The listener exists only while something is pending: a
 * permanent one would prompt on ordinary navigation and keep pages out of the back/forward cache.
 */
export function createSaveGuard(target: () => LeaveTarget | null = browserWindow) {
  let pending = 0;
  const warn = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    // Older browsers show the prompt only when returnValue is set.
    event.returnValue = "";
  };

  return async function whileSaving<T>(save: () => Promise<T>): Promise<T> {
    if (pending++ === 0) target()?.addEventListener("beforeunload", warn);
    try {
      return await save();
    } finally {
      if (--pending === 0) target()?.removeEventListener("beforeunload", warn);
    }
  };
}

/** Shared by every save in this tab, so overlapping saves keep the prompt until the last one lands. */
export const whileSaving = createSaveGuard();

/** The same vault, with every operation that encrypts for storage or writes covered by the guard. */
export function guardVaultWrites(vault: UnlockedVault, guard: typeof whileSaving = whileSaving): UnlockedVault {
  return {
    ...vault,
    sealRecord: (kind, plaintext) => guard(() => vault.sealRecord(kind, plaintext)),
    sealItem: (item) => guard(() => vault.sealItem(item)),
    putRecords: (records) => guard(() => vault.putRecords(records)),
    deleteRecords: (ids) => guard(() => vault.deleteRecords(ids)),
    putItem: (item) => guard(() => vault.putItem(item)),
    putJson: (kind, id, value) => guard(() => vault.putJson(kind, id, value)),
    putJsonIfUnchanged: (kind, id, value, expected) => guard(() => vault.putJsonIfUnchanged(kind, id, value, expected)),
    wipe: () => guard(() => vault.wipe()),
  };
}
