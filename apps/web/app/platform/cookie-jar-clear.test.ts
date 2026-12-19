import { afterEach, describe, expect, it, vi } from "vitest";
import { browserStore, clearPreferences } from "./cookie-jar-actions";
import { DEFAULT_CHOICES } from "./cookie-jar-store";
import { loadDesk, saveDesk } from "./desk-memory";
import { resetMemoryPrefs } from "./local-pref";

afterEach(() => { vi.unstubAllGlobals(); resetMemoryPrefs(); });

describe("clear preferences when storage is blocked", () => {
  it("forgets values held only in memory", () => {
    const choices = { ...DEFAULT_CHOICES, purposes: { "desk-memory": true } };
    const blocked = { local: null, session: null };
    expect(saveDesk(choices, { tray: [], lastTool: "piano" }, blocked).level).toBe("memory");
    expect(clearPreferences(null, null).removed).toContain("eic.desk.v1");
    expect(loadDesk(choices, blocked).lastTool).toBeNull();
  });
  it("returns null instead of throwing when the browser denies storage", () => {
    vi.stubGlobal("window", { get localStorage() { throw new DOMException("denied", "SecurityError"); } });
    expect(browserStore("localStorage")).toBeNull();
  });
});
