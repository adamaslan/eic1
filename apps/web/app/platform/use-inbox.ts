import { useEffect, useState } from "react";
import { useLocation } from "react-router";
import { listAllChatMessages, listConnections, summarizeInbox, type InboxEntry } from "@veil/features";
import type { UnlockedVault } from "@veil/vault";
import { RELAY_APPLIED_EVENT } from "~/platform/relay-background";

/**
 * The Direct inbox, re-read from the vault whenever the route changes (opening a chat marks it
 * read) or the background relay pass saves something new. entries is null while the first read runs.
 * A failed read keeps the last entries for this vault; with none to keep, failed is true.
 */
export function useInbox(vault: UnlockedVault | null): { entries: InboxEntry[] | null; failed: boolean } {
  const { pathname } = useLocation();
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{ vault: UnlockedVault; entries: InboxEntry[] | null; failed: boolean } | null>(null);
  useEffect(() => {
    const bump = () => setRevision((n) => n + 1);
    window.addEventListener(RELAY_APPLIED_EVENT, bump);
    return () => window.removeEventListener(RELAY_APPLIED_EVENT, bump);
  }, []);
  useEffect(() => {
    if (!vault) return;
    let live = true;
    void Promise.all([listConnections(vault), listAllChatMessages(vault)])
      .then(([connections, messages]) => { if (live) setState({ vault, entries: summarizeInbox(connections, messages), failed: false }); })
      .catch(() => {
        if (live) setState((previous) => {
          const kept = previous && previous.vault === vault ? previous.entries : null;
          return { vault, entries: kept, failed: kept === null };
        });
      });
    return () => { live = false; };
  }, [vault, pathname, revision]);
  const current = state && state.vault === vault ? state : null;
  return { entries: current?.entries ?? null, failed: current?.failed ?? false };
}
