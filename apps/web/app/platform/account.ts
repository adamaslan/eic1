import { ACCOUNT_STORAGE_KEY, createAccountClient, identityStatement, socialBackendEnabled, type AccountClient, type PublicIdentity } from "@veil/social";
import { encodeBase64 } from "@veil/core";
import { signPayload } from "@veil/crypto";
import { ensureAuthorId, loadOrCreateShareIdentity, loadSettings } from "@veil/features";
import type { UnlockedVault } from "@veil/vault";
import { newItemId } from "~/platform/vault-service";

const url = import.meta.env.VITE_EIC_SUPABASE_URL as string | undefined;
const publishableKey = import.meta.env.VITE_EIC_SUPABASE_KEY as string | undefined;

export const accountsAvailable = socialBackendEnabled(import.meta.env) && Boolean(url && publishableKey);

/** Off until the migration, auth hook and email settings are in place (docs/password-login-setup.md). */
export const passwordLoginAvailable = accountsAvailable && import.meta.env.VITE_EIC_PASSWORD_LOGIN === "on";

let client: AccountClient | null = null;

/** Created on first use, so nothing contacts the account service until a screen asks. */
export function accountClient(): AccountClient {
  client ??= createAccountClient(url as string, publishableKey as string);
  return client;
}

/** True when this browser already signed in, checked without loading or contacting anything. */
export function hasAccountSession(): boolean {
  try {
    return localStorage.getItem(ACCOUNT_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

/** Re-reads the sign-in gate when another tab signs in or out, or this tab is shown again. */
export function subscribeAccountSession(changed: () => void): () => void {
  window.addEventListener("storage", changed);
  window.addEventListener("focus", changed);
  return () => {
    window.removeEventListener("storage", changed);
    window.removeEventListener("focus", changed);
  };
}

/** Drops this browser's account sign-in without contacting the server. */
export function forgetAccountSession(): void {
  try {
    localStorage.removeItem(ACCOUNT_STORAGE_KEY);
    localStorage.removeItem(`${ACCOUNT_STORAGE_KEY}-code-verifier`);
  } catch {
    // Blocked storage never held a session.
  }
}

/** The vault's public identity, with its own signature tying it to this account. */
export async function publicIdentity(vault: UnlockedVault, userId: string): Promise<PublicIdentity> {
  // Read back what was stored: if another tab created these first or last, upload what the vault kept.
  await ensureAuthorId(vault, await loadSettings(vault), newItemId);
  await loadOrCreateShareIdentity(vault);
  const settings = await loadSettings(vault);
  const identity = await loadOrCreateShareIdentity(vault);
  const authorId = settings.authorId as string;
  const signingKey = encodeBase64(identity.publicKey);
  const proof = await signPayload(identity.secretKey, new TextEncoder().encode(identityStatement(userId, authorId, signingKey)));
  return { authorId, signingKey, keyProof: encodeBase64(proof) };
}
