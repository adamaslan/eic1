import { AppError } from "@veil/core";

/** Most mail apps truncate or refuse mailto URLs past roughly 2000 characters. */
export const MAX_MAILTO_LENGTH = 2000;

// Deliberately loose: the mail app does the real validation. This only rejects input that
// could not be one address (spaces, commas, missing parts) so a typo fails here, visibly.
const EMAIL_PATTERN = /^[^\s@,;:<>"?&#%\\]+@[^\s@,;:<>"?&#%\\]+\.[^\s@,;:<>"?&#%\\]+$/;

export type ConnectEmail = { subject: string; body: string; href: string };

/**
 * Wraps an existing connect link (from buildConnectLink) in a ready-to-send email. The link is
 * the same signed card the "Text my connect link" button sends - nothing extra goes in. `to` is
 * optional; without it the mail app opens with the recipient left blank.
 */
export function buildConnectEmail(input: { link: string; handle: string; to?: string }): ConnectEmail {
  const to = input.to?.trim() ?? "";
  if (to && !EMAIL_PATTERN.test(to)) {
    throw new AppError("That email address does not look right.");
  }
  const subject = `Connect with me on Everybody is Cool (@${input.handle})`;
  const body = [
    "Hi!",
    "",
    `I'm @${input.handle} on Everybody is Cool. Open this link to connect with me - one tap adds me and opens our chat:`,
    "",
    input.link,
    "",
    "Then send me your own connect link (Connections > Email my connect link) so I can add you too.",
  ].join("\n");
  // encodeURIComponent, not URLSearchParams: mail apps read "+" literally, so spaces must be %20.
  const href = `mailto:${encodeURIComponent(to).replace(/%40/g, "@")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  if (href.length > MAX_MAILTO_LENGTH) {
    throw new AppError("Your connect link is too long to email. Use Text my connect link instead.");
  }
  return { subject, body, href };
}
