import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { timeAgo } from "@veil/core";
import { filterInbox, inboxName, inboxPreview, type InboxEntry } from "@veil/features";
import type { Route } from "./+types/messages";
import { Window } from "~/ui95/Window";
import { PersonCircle } from "~/components/person-circle";
import { useSessionStore } from "~/platform/session";
import { useInbox } from "~/platform/use-inbox";

export function meta(_args: Route.MetaArgs) {
  return [{ title: "Messages — Everybody is Cool" }];
}

// Pure presentational half, exported for render tests. Instagram Direct layout: a story-style
// row of friends to start a chat in one tap, a search box, then conversations newest first.
export function InboxView({ entries, failed = false, query, onQuery, now }: { entries: InboxEntry[] | null; failed?: boolean; query: string; onQuery: (value: string) => void; now: Date }) {
  const shown = entries ? filterInbox(entries, query) : [];
  const unreadThreads = entries?.filter((e) => e.unread > 0).length ?? 0;
  return (
    <Window title={unreadThreads > 0 ? `Messages (${unreadThreads} unread)` : "Messages"}>
      <div className="flex flex-col gap-3 text-[12px]">
        {entries && entries.length > 0 && (
          // Quick-start row: every friend as a round avatar, unread ones ringed, one tap opens the chat.
          <ul className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-1 [scrollbar-width:none]" aria-label="Start a chat">
            {entries.map(({ connection, unread }) => (
              <li key={connection.id} className="shrink-0">
                <Link to={`/chat/${connection.id}`} className="flex w-16 flex-col items-center gap-1 text-center" aria-label={`Open chat with ${inboxName(connection)}`}>
                  <PersonCircle id={connection.id} name={connection.nickname ?? connection.handle} authorId={connection.id} size={52} ring={unread > 0} />
                  <span className="w-full truncate">{connection.nickname ?? connection.handle}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <label className="flex flex-col gap-1">
          <span className="sr-only">Search messages</span>
          <input
            type="search"
            className="min-h-[40px] w-full rounded-full bg-white px-4 text-[13px] text-black outline-none"
            placeholder="🔍 Search"
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            disabled={!entries || entries.length === 0}
          />
        </label>
        {entries === null ? (
          failed ? (
            <p role="alert" className="bg-white p-4 font-bold">Your messages couldn&apos;t be loaded. Reload the page to try again.</p>
          ) : (
            <p>Loading…</p>
          )
        ) : entries.length === 0 ? (
          <div className="flex flex-col items-center gap-2 bg-white p-4 text-center">
            <p className="text-[28px]" aria-hidden="true">💌</p>
            <p className="text-[14px] font-bold">Your messages</p>
            <p>Add a friend to start chatting. Find people on Discover, or text your link to someone you know.</p>
            <div className="flex flex-wrap justify-center gap-2">
              <Link to="/discover" className="rounded-full bg-[var(--w95-title-a)] px-4 py-2 font-bold text-white">Find people</Link>
              <Link to="/profile" className="rounded-full border border-[var(--w95-muted)] bg-white px-4 py-2 font-bold text-black">Share my profile</Link>
            </div>
          </div>
        ) : shown.length === 0 ? (
          <p>No one matches “{query.trim()}”.</p>
        ) : (
          <ul className="flex flex-col" aria-label="Conversations">
            {shown.map(({ connection, last, unread }) => (
              <li key={connection.id}>
                <Link to={`/chat/${connection.id}`} className="flex min-h-[64px] items-center gap-3 bg-white px-2 py-2 hover:bg-[#eef]">
                  <PersonCircle id={connection.id} name={connection.nickname ?? connection.handle} authorId={connection.id} size={48} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className={`truncate text-[13px] ${unread > 0 ? "font-bold" : ""}`}>{inboxName(connection)}</span>
                    <span className={`truncate ${unread > 0 ? "font-bold text-black" : "text-[var(--w95-muted)]"}`}>
                      {inboxPreview(last)}
                      {last && <span className="font-normal text-[var(--w95-muted)]"> · {timeAgo(last.sentAt, now)}</span>}
                    </span>
                  </span>
                  {unread > 0 && (
                    <span className="flex items-center gap-1" aria-label={`${unread} unread message${unread === 1 ? "" : "s"}`}>
                      <span className="h-2.5 w-2.5 rounded-full bg-[#3797f0]" aria-hidden="true" />
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
        {entries && entries.length > 0 && (
          <p className="text-[var(--w95-muted)]">
            Want more friends? <Link to="/discover" className="underline">Find people</Link> · <Link to="/connections" className="underline">Manage friends</Link>
          </p>
        )}
      </div>
    </Window>
  );
}

export default function Messages() {
  const vault = useSessionStore((state) => state.vault);
  const { entries, failed } = useInbox(vault);
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  return (
    <div
      className="mx-auto w-full max-w-[640px]"
      onKeyDown={(event) => {
        // Enter in the search box with exactly one match opens that chat, like jumping to a result.
        if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement) || !entries) return;
        const matches = filterInbox(entries, query);
        if (query.trim() && matches.length === 1) navigate(`/chat/${matches[0].connection.id}`);
      }}
    >
      <InboxView entries={entries} failed={failed} query={query} onQuery={setQuery} now={new Date()} />
    </div>
  );
}
