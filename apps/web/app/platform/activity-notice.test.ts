import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { ACTIVITY_NOTICE_DEFAULT, activityNotice } from "./activity-notice";

it("is off by default", () => {
  expect(ACTIVITY_NOTICE_DEFAULT).toBe(false);
  expect(activityNotice()).toBeNull();
});

it("returns nothing unless the owner has explicitly opted in", () => {
  expect(activityNotice(false)).toBeNull();
  // Truthy but non-boolean values are not consent.
  expect(activityNotice("yes" as unknown as boolean)).toBeNull();
  expect(activityNotice(1 as unknown as boolean)).toBeNull();
});

it("returns the same fixed two-field notice on every call", () => {
  const first = activityNotice(true);
  expect(first).toEqual({ title: "EIC", body: "You have new activity. Open EIC to see it." });
  expect(Object.keys(first ?? {}).sort()).toEqual(["body", "title"]);
  expect(activityNotice(true)).toEqual(first);
});

it("returns a copy, so a caller cannot change the shared notice", () => {
  const notice = activityNotice(true);
  if (notice) (notice as { body: string }).body = "tampered";
  expect(activityNotice(true)?.body).toBe("You have new activity. Open EIC to see it.");
});

it("contains no digits, handles or message-like text", () => {
  const text = JSON.stringify(activityNotice(true));
  expect(text).not.toMatch(/\d/);
  expect(text).not.toMatch(/@|https?:|\/\?|connect=/);
});

it("has no storage, network or notification API in its source", () => {
  const source = readFileSync(fileURLToPath(new URL("./activity-notice.ts", import.meta.url)), "utf8");
  for (const banned of ["localStorage", "sessionStorage", "indexedDB", "fetch(", "Notification", "pushManager", "navigator.serviceWorker"]) {
    expect(source.includes(banned), banned).toBe(false);
  }
});
