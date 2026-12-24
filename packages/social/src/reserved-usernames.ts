// Usernames that can never be claimed, because they are app paths or words the app may need.
// The first group is derived from apps/web/app/routes.ts and is checked by a test; the second
// group is reserved ahead of time. The migration seeds private.reserved_usernames from this list.

export const ROUTE_RESERVED_USERNAMES = [
  "showcase", "shared", "unlock", "learn-piano", "music-library", "cookie-jar", "stickers",
  "item", "vault", "tools", "profile", "chat", "graph", "messages", "discover", "connections",
  "word-graphs", "draw", "compose", "market", "feed",
] as const;

export const FUTURE_RESERVED_USERNAMES = [
  "about", "admin", "api", "auth", "block", "blocks", "billing", "edit", "friends", "help",
  "home", "inbox", "landing", "login", "logout", "me", "new", "not-found", "notifications",
  "null", "onboarding", "privacy", "root", "search", "settings", "sign-in", "sign-out",
  "sign-up", "signup", "support", "system", "terms", "undefined", "user", "users", "well-known",
] as const;

export const RESERVED_USERNAMES: readonly string[] = [
  ...new Set([...ROUTE_RESERVED_USERNAMES, ...FUTURE_RESERVED_USERNAMES]),
].sort();

/** Feature flag. Off unless the build sets VITE_EIC_SOCIAL_BACKEND to "on". */
export function socialBackendEnabled(env: Record<string, string | undefined>): boolean {
  return env.VITE_EIC_SOCIAL_BACKEND === "on";
}
