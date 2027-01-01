// Google account, username and friends on Supabase. Only this file talks to Supabase.
// Nothing from the vault is uploaded except the public identity a username is tied to.
import type { SupabaseClient } from "@supabase/supabase-js";
import { SocialError, type SocialErrorCode } from "./client";

export const ACCOUNT_STORAGE_KEY = "eic.account.v1";
export const USERNAME_PATTERN = /^[a-z0-9_]{3,30}$/;

/** Supabase Auth needs an email, so a username account gets this address. No mail is ever sent to it. */
export const PASSWORD_EMAIL_DOMAIN = "users.everybodyiscool.netlify.app";
export const MIN_PASSWORD_LENGTH = 8;

const passwordEmail = (username: string) => `${username}@${PASSWORD_EMAIL_DOMAIN}`;

export interface AccountUser {
  id: string;
  email: string;
  /** Set only for username+password accounts: the login name, which is also their username. */
  passwordUsername?: string;
}

export interface AccountProfile {
  userId: string;
  username: string;
}

export interface AccountFriend extends AccountProfile {
  state: "accepted" | "requested" | "incoming";
}

export interface PublicIdentity {
  authorId: string;
  signingKey: string;
  keyProof: string;
}

/** The statement a vault signs to tie its public key to one account and author id. */
export function identityStatement(userId: string, authorId: string, signingKey: string): string {
  return `eic-account-v1\n${userId}\n${authorId}\n${signingKey}`;
}

export function toSocialError(error: { message?: string; code?: string }): SocialError {
  const text = error.message ?? "";
  const known: [RegExp, SocialErrorCode, string][] = [
    [/username_reserved/, "username_reserved", "That username is reserved. Pick another."],
    [/rate_limited/, "rate_limited", "Too many requests today. Try again tomorrow."],
    [/invalid_credentials|Invalid login credentials/, "bad_login", "Wrong username or password."],
    [/user_already_exists|already registered/, "username_taken", "That username is taken."],
    [/weak_password/, "weak_password", "Pick a longer or less common password."],
    [/over_request_rate_limit|over_email_send_rate_limit/, "rate_limited", "Too many tries. Wait a few minutes and try again."],
    [/username_only|email_provider_disabled|signup_disabled/, "blocked", "Password accounts are not switched on here."],
    [/username_taken|profiles_username_key/, "username_taken", "That username is taken."],
    [/profiles_pkey/, "profile_exists", "This account already has a username."],
    [/unavailable/, "blocked", "That person is not available."],
  ];
  const hit = known.find(([pattern]) => pattern.test(text) || pattern.test(error.code ?? ""));
  if (hit) return new SocialError(hit[1], hit[2]);
  return new SocialError("network", "The account service did not answer. Check your connection and try again.");
}

export function createAccountClient(url: string, publishableKey: string) {
  // Loaded on first use: supabase-js reads localStorage as soon as it is imported, which throws where
  // storage is blocked and stopped every screen that imports this file from loading.
  let loading: Promise<SupabaseClient> | null = null;
  // A failed load is forgotten, so the next call (for example "Try again") loads again.
  const connect = () =>
    (loading ??= import("@supabase/supabase-js")
      .then(({ createClient }) =>
        createClient(url, publishableKey, {
          auth: { flowType: "pkce", storageKey: ACCOUNT_STORAGE_KEY, detectSessionInUrl: true, persistSession: true },
        }),
      )
      .catch((error: unknown) => {
        loading = null;
        throw error;
      }));

  async function user(): Promise<AccountUser | null> {
    const supabase = await connect();
    const { data, error } = await supabase.auth.getSession();
    if (error) throw toSocialError(error);
    const found = data.session?.user;
    if (!found) return null;
    const email = found.email ?? "";
    const [name, domain] = email.split("@");
    return { id: found.id, email, ...(domain === PASSWORD_EMAIL_DOMAIN ? { passwordUsername: name } : {}) };
  }

  async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
    const supabase = await connect();
    const { data, error } = await supabase.rpc(name, args);
    if (error) throw toSocialError(error);
    return data as T;
  }

  return {
    user,
    async signInWithGoogle(redirectTo: string): Promise<void> {
      const supabase = await connect();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo, queryParams: { prompt: "select_account" } },
      });
      if (error) throw toSocialError(error);
    },
    async logInWithPassword(username: string, password: string): Promise<void> {
      const supabase = await connect();
      const { error } = await supabase.auth.signInWithPassword({ email: passwordEmail(username), password });
      if (error) throw toSocialError(error);
    },
    async createPasswordAccount(username: string, password: string): Promise<void> {
      const supabase = await connect();
      const { data, error } = await supabase.auth.signUp({ email: passwordEmail(username), password });
      if (error) throw toSocialError(error);
      // No session means "Confirm email" is still on, and that mail can never arrive.
      if (!data.session) throw new SocialError("blocked", "Password accounts are not switched on here.");
    },
    async signOut(): Promise<void> {
      const supabase = await connect();
      // This device only: signing out on a laptop must not sign the phone out.
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw toSocialError(error);
    },
    async myProfile(userId: string): Promise<AccountProfile | null> {
      const supabase = await connect();
      const { data, error } = await supabase.from("profiles").select("user_id, username").eq("user_id", userId).maybeSingle();
      if (error) throw toSocialError(error);
      return data ? { userId: data.user_id as string, username: data.username as string } : null;
    },
    async createProfile(userId: string, username: string, identity: PublicIdentity): Promise<void> {
      const supabase = await connect();
      const { error } = await supabase.from("profiles").insert({
        user_id: userId,
        username,
        display_name: username,
        author_id: identity.authorId,
        signing_key: identity.signingKey,
        key_proof: identity.keyProof,
      });
      if (error) throw toSocialError(error);
    },
    async friends(): Promise<AccountFriend[]> {
      const rows = await rpc<{ peer_id: string; state: AccountFriend["state"] }[]>("my_connections");
      if (rows.length === 0) return [];
      const supabase = await connect();
      const { data, error } = await supabase.from("profiles").select("user_id, username").in("user_id", rows.map((row) => row.peer_id));
      if (error) throw toSocialError(error);
      const names = new Map((data ?? []).map((row) => [row.user_id as string, row.username as string]));
      return rows
        .flatMap((row) => {
          const username = names.get(row.peer_id);
          return username ? [{ userId: row.peer_id, username, state: row.state }] : [];
        })
        .sort((a, b) => a.username.localeCompare(b.username));
    },
    async addByUsername(username: string): Promise<"pending" | "accepted"> {
      const found = await rpc<{ user_id: string }[]>("find_username", { name: username });
      if (found.length === 0) throw new SocialError("blocked", "No one has that username.");
      if (found[0].user_id === (await user())?.id) throw new SocialError("blocked", "That's your own username.");
      return rpc("request_connection", { target: found[0].user_id });
    },
    async respond(requesterId: string, accept: boolean): Promise<void> {
      await rpc("respond_connection", { requester: requesterId, accept });
    },
    async remove(otherId: string): Promise<void> {
      await rpc("remove_connection", { other: otherId });
    },
  };
}

export type AccountClient = ReturnType<typeof createAccountClient>;
