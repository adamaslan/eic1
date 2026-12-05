import { describe, expect, it } from "vitest";
import { AppError } from "@veil/core";
import { MAX_MAILTO_LENGTH, buildConnectEmail } from "./connect-email";

const LINK = "https://everybodyiscool.netlify.app/#connect=abc123_-";

const params = (href: string) => new URLSearchParams(href.slice(href.indexOf("?") + 1).replace(/\+/g, "%2B"));

describe("buildConnectEmail", () => {
  it("builds a mailto link whose body carries the connect link unchanged", () => {
    const email = buildConnectEmail({ link: LINK, handle: "bob", to: "amy@example.com" });
    expect(email.href.startsWith("mailto:amy@example.com?")).toBe(true);
    expect(params(email.href).get("subject")).toBe(email.subject);
    expect(params(email.href).get("body")).toBe(email.body);
    expect(email.body).toContain(LINK);
    expect(email.subject).toContain("@bob");
  });

  it("encodes spaces as %20, never +", () => {
    const { href } = buildConnectEmail({ link: LINK, handle: "bob" });
    expect(href).not.toContain("+");
    expect(href).toContain("%20");
  });

  it("leaves the recipient blank when none is given", () => {
    expect(buildConnectEmail({ link: LINK, handle: "bob" }).href.startsWith("mailto:?subject=")).toBe(true);
    expect(buildConnectEmail({ link: LINK, handle: "bob", to: "   " }).href.startsWith("mailto:?subject=")).toBe(true);
  });

  it("rejects input that cannot be a single address, including header injection attempts", () => {
    for (const to of ["not-an-email", "a@b", "a@b.com, c@d.com", "a@b.com?cc=evil@x.com", "a b@c.com", "Bcc:amy@example.com", "a@b.com&cc=x@y.com", "a@b.com\nBcc: x@y.com"]) {
      expect(() => buildConnectEmail({ link: LINK, handle: "bob", to }), to).toThrow(AppError);
    }
  });

  it("refuses to build a mailto URL past the length mail apps accept", () => {
    const link = `${LINK}${"x".repeat(MAX_MAILTO_LENGTH)}`;
    expect(() => buildConnectEmail({ link, handle: "bob" })).toThrow(/too long to email/);
  });
});
