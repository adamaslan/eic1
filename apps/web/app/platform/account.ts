import { ACCOUNT_STORAGE_KEY, createAccountClient, identityStatement, socialBackendEnabled, type AccountClient, type PublicIdentity } from "@veil/social";
import { encodeBase64 } from "@veil/core";
import { signPayload } from "@veil/crypto";
import { ensureAuthorId, loadOrCreateShareIdentity, loadSettings } from "@veil/features";
import type { UnlockedVault } from "@veil/vault";
import { newItemId } from "~/platform/vault-service";

const url = import.meta.env.VITE_EIC_SUPABASE_URL as string | undefined;
const publishableKey = import.meta.env.VITE_EIC_SUPABASE_KEY as string | undefined;

export const accountsAvailable = socialBackendEnabled(import.meta.env) && Boolean(url && publishableKey);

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

/** The vault's public identity, with its own signature tying it to this account. */
export async function publicIdentity(vault: UnlockedVault, userId: string): Promise<PublicIdentity> {
  const settings = await ensureAuthorId(vault, await loadSettings(vault), newItemId);
  const identity = await loadOrCreateShareIdentity(vault);
  const authorId = settings.authorId as string;
  const signingKey = encodeBase64(identity.publicKey);
  const proof = await signPayload(identity.secretKey, new TextEncoder().encode(identityStatement(userId, authorId, signingKey)));
  return { authorId, signingKey, keyProof: encodeBase64(proof) };
}
