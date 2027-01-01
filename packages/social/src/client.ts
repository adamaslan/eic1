// The one interface screens use for accounts, friends, messages and vault sync.
// Screens never call Supabase directly; the Supabase adapter (stage 1+) implements this.
// While VITE_EIC_SOCIAL_BACKEND is off, the disabled client below is used and every call rejects.

export type SocialErrorCode =
  | "social_backend_disabled"
  | "not_signed_in"
  | "username_taken"
  | "bad_login"
  | "weak_password"
  | "username_reserved"
  | "profile_exists"
  | "rate_limited"
  | "blocked"
  | "network";

export class SocialError extends Error {
  constructor(readonly code: SocialErrorCode, message: string = code) {
    super(message);
    this.name = "SocialError";
  }
}

export interface Profile {
  userId: string;
  username: string;
  displayName: string;
  bio: string;
  listed: boolean;
}

export type FriendState = "pending-out" | "pending-in" | "friends";

export interface Friend {
  userId: string;
  username: string;
  state: FriendState;
}

export interface MessageRef {
  /** Client-chosen id, so a retry after a dropped connection cannot send twice. */
  id: string;
  conversationWith: string;
  sentAt: string;
}

export interface ReceivedMessage extends MessageRef {
  /** Encrypted payload from the sender; callers decrypt it locally. */
  ciphertext: string;
}

export interface SocialClient {
  account: {
    /** Starts Google sign-in. Resolves once the browser has the session, or rejects. */
    signIn(): Promise<void>;
    signOut(): Promise<void>;
    me(): Promise<Profile | null>;
    setUsername(username: string, displayName: string): Promise<Profile>;
  };
  friends: {
    list(): Promise<Friend[]>;
    request(username: string): Promise<void>;
    accept(userId: string): Promise<void>;
    remove(userId: string): Promise<void>;
    block(userId: string): Promise<void>;
  };
  messages: {
    send(input: { id: string; to: string; ciphertext: string }): Promise<MessageRef>;
    /** Messages newer than the cursor, including ones missed while offline. */
    since(cursor: string | null): Promise<{ messages: ReceivedMessage[]; cursor: string }>;
    /** Subscribes to hints. A hint carries an id only; read the row with since(). */
    onHint(handler: (id: string) => void): () => void;
  };
  vault: {
    /** Compare-and-set write: fails with a conflict error if the stored version moved. */
    putRecord(input: { name: string; expectedVersion: number | null; blob: string }): Promise<number>;
    getRecords(names: string[]): Promise<Array<{ name: string; version: number; blob: string }>>;
  };
}

/** Used whenever the flag is off. Every call rejects, so no code path can reach the network. */
export const disabledSocialClient: SocialClient = {
  account: {
    signIn: () => Promise.reject(new SocialError("social_backend_disabled")),
    signOut: () => Promise.reject(new SocialError("social_backend_disabled")),
    me: () => Promise.reject(new SocialError("social_backend_disabled")),
    setUsername: () => Promise.reject(new SocialError("social_backend_disabled")),
  },
  friends: {
    list: () => Promise.reject(new SocialError("social_backend_disabled")),
    request: () => Promise.reject(new SocialError("social_backend_disabled")),
    accept: () => Promise.reject(new SocialError("social_backend_disabled")),
    remove: () => Promise.reject(new SocialError("social_backend_disabled")),
    block: () => Promise.reject(new SocialError("social_backend_disabled")),
  },
  messages: {
    send: () => Promise.reject(new SocialError("social_backend_disabled")),
    since: () => Promise.reject(new SocialError("social_backend_disabled")),
    onHint: () => () => undefined,
  },
  vault: {
    putRecord: () => Promise.reject(new SocialError("social_backend_disabled")),
    getRecords: () => Promise.reject(new SocialError("social_backend_disabled")),
  },
};
