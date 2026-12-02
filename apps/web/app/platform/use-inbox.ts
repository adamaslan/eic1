import { useEffect, useState } from "react";
import { useLocation } from "react-router";
import { listAllChatMessages, listConnections, summarizeInbox, type InboxEntry } from "@veil/features";
import type { UnlockedVault } from "@veil/vault";
import { RELAY_APPLIED_EVENT } from "~/platform/relay-background";

/**
 * The Direct inbox, re-read from the vault whenever the route changes (opening a chat marks it
 * read) or the background relay pass saves something new. null while the first read runs.
 */
export function useInbox(vault: UnlockedVault | null): InboxEntry[] | null {
  const { pathname } = useLocation();
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{ vault: UnlockedVault; entries: InboxEntry[] } | null>(null);
  useEffect(() => {
    const bump = () => setRevision((n) => n + 1);
    window.addEventListener(RELAY_APPLIED_EVENT, bump);
    return () => window.removeEventListener(RELAY_APPLIED_EVENT, bump);
  }, []);
  useEffect(() => {
    if (!vault) return;
    let live = true;
    void Promise.all([listConnections(vault), listAllChatMessages(vault)])
      .then(([connections, messages]) => { if (live) setState({ vault, entries: summarizeInbox(connections, messages) }); })
      .catch(() => { if (live) setState({ vault, entries: [] }); });
    return () => { live = false; };
  }, [vault, pathname, revision]);
  return state && state.vault === vault ? state.entries : null;
}
