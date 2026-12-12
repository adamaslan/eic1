import { useEffect, useState, useSyncExternalStore } from "react";
import { Link } from "react-router";
import { Window } from "~/ui95/Window";
import { Button95 } from "~/ui95/Button95";
import { DirectoryController, searchCards, type DirectoryCard } from "~/platform/discover-controller";
import { PersonCircle } from "~/components/person-circle";

export function DiscoverDirectory({ controller }: { controller: DirectoryController }) {
  const state = useSyncExternalStore(controller.subscribe, controller.snapshot, controller.snapshot);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<DirectoryCard["id"] | null>(null);
  const selected = state.cards.find((card) => card.id === selectedId);
  const [editing, setEditing] = useState(false);
  // Deliberately blank. Existing private profile data is never copied into a public card.
  const [name, setName] = useState(""); const [handle, setHandle] = useState(""); const [bio, setBio] = useState("");
  useEffect(() => { void controller.load(); }, [controller]);
  const cards = searchCards(state.cards, query);
  return (
    <div className="mx-auto flex w-full max-w-[960px] flex-col gap-3 text-[12px]">
      <Window title="Discover">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h1 className="text-lg font-bold">Find your people</h1><p>Browse people who chose to be here.</p></div>
            <span className="flex gap-3"><Link className="inline-flex min-h-[44px] items-center underline" to="/messages">Messages</Link><Link className="inline-flex min-h-[44px] items-center underline" to="/connections">Friends &amp; chats</Link></span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border border-[var(--w95-muted)] bg-white p-3">
            <div><p className="font-bold">{state.visibility === "listed" ? "You are in Discover" : state.visibility === "hidden" ? "You are hidden from Discover" : "Visibility not confirmed"}</p><p>{state.loadStatus === "unavailable" ? "Discover is unavailable, so we can’t check who can see your card right now." : "Hiding keeps your friends and chats."}</p></div>
            {state.ready && state.visibility === "listed" && (
              <Button95 disabled={!state.ready || state.busy} onClick={() => { void controller.hide(); }}>Hide me from Discover</Button95>
            )}
            {state.ready && state.visibility === "hidden" && <Button95 disabled={state.busy} onClick={() => setEditing(!editing)}>Show me in Discover</Button95>}
          </div>
          {state.ready && editing && state.visibility === "hidden" && <form className="flex flex-col gap-2 border border-[var(--w95-muted)] p-3" onSubmit={(event) => { event.preventDefault(); void controller.publish({ name, handle, bio }); }}>
            <h2 className="font-bold">Choose your public card</h2>
            <p>Only the name, handle and bio you enter here are listed. Your private profile is not copied.</p>
            <label className="flex flex-col gap-1">Public name<input className="min-h-[44px] bg-white px-2 text-black" required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label className="flex flex-col gap-1">Public handle<input className="min-h-[44px] bg-white px-2 text-black" required maxLength={30} value={handle} onChange={(e) => setHandle(e.target.value)} /></label>
            <label className="flex flex-col gap-1">Short bio (optional)<textarea className="min-h-[66px] bg-white p-2 text-black" maxLength={160} value={bio} onChange={(e) => setBio(e.target.value)} /></label>
            <div className="flex gap-2"><Button95 type="submit" disabled={state.busy}>List this card</Button95><Button95 type="button" disabled={state.busy} onClick={() => setEditing(false)}>Cancel</Button95></div>
          </form>}
          {state.ready && state.ownCard && <p className="border border-[var(--w95-muted)] bg-white p-2">Your listed card: <b>{state.ownCard.name}</b> @{state.ownCard.handle}{state.ownCard.bio && ` · ${state.ownCard.bio}`}</p>}
          {state.error && <p role="alert" className="border border-red-700 bg-[#fff0f0] p-2 text-black">{state.error}</p>}
          {state.notice && <p role="status">{state.notice}</p>}
          {!state.ready && !state.busy && <Button95 onClick={() => { void controller.load(); }}>{state.checkingVisibility ? "Check visibility" : "Try again"}</Button95>}
          {state.ready && state.incoming.length > 0 && (
            // Instagram's "Follow requests" strip: pinned above search so a request is never missed.
            <section className="flex flex-col gap-2 border-2 border-[#3797f0] bg-white p-2" aria-label="Incoming requests">
              <p className="font-bold">{state.incoming.length} {state.incoming.length === 1 ? "person wants" : "people want"} to connect with you</p>
              {state.incoming.map((id) => {
                const name = state.cards.find((card) => card.id === id)?.name ?? "Someone on Discover";
                return (
                  <div key={id} className="flex flex-wrap items-center gap-2">
                    <PersonCircle id={id} name={name} authorId={null} size={36} />
                    <span className="min-w-0 flex-1 break-all font-bold">{name}</span>
                    <Button95 disabled={state.busy} onClick={() => { void controller.accept(id); }}>Accept</Button95>
                    <Button95 disabled={state.busy} onClick={() => { void controller.decline(id); }}>Decline</Button95>
                    <Button95 disabled={state.busy} onClick={() => { void controller.block(id); }}>Block</Button95>
                  </div>
                );
              })}
              <p className="text-[12px] text-[var(--w95-muted)]">Accepting shares your connect with them and imports theirs. Nothing is shared until you accept. Then say hi from <Link to="/messages" className="underline">Messages</Link>.</p>
            </section>
          )}
          <label className="flex flex-col gap-1 font-bold"><span className="sr-only">Search people</span><input aria-label="Search people" className="min-h-[44px] w-full rounded-full bg-white px-4 font-normal text-black" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="🔍 Search name, handle or interest" disabled={!state.ready} /></label>
          {state.busy && <p role="status">Working...</p>}
          {state.ready && <p>{cards.length} {cards.length === 1 ? "person" : "people"}{query.trim() ? " found" : " to discover"}</p>}
          {state.ready && cards.length === 0 && <p>No people match. Try a different name or interest.</p>}
          {state.ready && <p className="text-[12px] text-[var(--w95-muted)]">Connect sends a request, not a message. No chat opens until both people agree.</p>}
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4" aria-label="People to discover">
            {state.ready && cards.map((card) => {
              const requested = state.requested.includes(card.id);
              return <li key={card.id} className="flex min-w-0 flex-col items-center gap-2 border border-[var(--w95-muted)] bg-white p-3 text-center">
                {/* Tapping the avatar or name opens the card, like tapping a profile in Explore. */}
                <button type="button" className="flex flex-col items-center gap-1" onClick={() => setSelectedId(card.id)} aria-label={`View ${card.name}`}>
                  <PersonCircle id={card.id} name={card.name} authorId={null} size={64} />
                  <span className="font-bold break-words">{card.name}</span>
                  <span className="text-[var(--w95-muted)]">@{card.handle}</span>
                </button>
                <p className="line-clamp-2 min-h-9 break-words">{card.bio || "No bio yet."}</p>
                {/* One tap sends the request straight from the grid - no detour through the profile sheet. */}
                <button
                  type="button"
                  className={`min-h-[36px] w-full rounded-lg px-3 font-bold ${requested ? "bg-[#efefef] text-black" : "bg-[#3797f0] text-white"} disabled:opacity-60`}
                  disabled={state.busy || requested}
                  onClick={() => { void controller.request(card.id); }}
                  aria-label={requested ? `Request sent to ${card.name}` : `Connect with ${card.name}`}
                >
                  {requested ? "Requested" : "Connect"}
                </button>
              </li>;
            })}
          </ul>
          {state.ready && state.blocked.length > 0 && (
            <details className="border border-[var(--w95-muted)] p-2">
              <summary className="min-h-[44px] cursor-pointer content-center font-bold">Blocked on this device ({state.blocked.length})</summary>
              <p>Blocking is kept only on this device and is never sent to them. Their requests are declined; friends and chats you already have are unchanged.</p>
              <ul className="flex flex-col gap-2" aria-label="Blocked people">
                {state.blocked.map((person) => <li key={person.id} className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 break-all">{person.name}{person.handle && ` @${person.handle}`}</span>
                  <Button95 disabled={state.busy} onClick={() => { void controller.unblock(person.id); }}>Unblock</Button95>
                </li>)}
              </ul>
            </details>
          )}
        </div>
      </Window>
      {state.ready && selected && <Window title={`About ${selected.name}`}><section aria-label={`Profile for ${selected.name}`} className="flex flex-col gap-3">
        <div className="flex items-center gap-3"><PersonCircle id={selected.id} name={selected.name} authorId={null} size={64} /><h2 className="text-base font-bold">{selected.name} <span className="block text-[12px] font-normal">@{selected.handle}</span></h2></div><p className="break-words">{selected.bio || "No bio yet."}</p><p>Adding sends a request, not a message. No chat opens until both people agree.</p>
        <div className="flex flex-wrap gap-2"><Button95 disabled={state.busy || state.requested.includes(selected.id)} onClick={() => { void controller.request(selected.id); }}>{state.requested.includes(selected.id) ? "Request sent" : `Add ${selected.name}`}</Button95><Button95 onClick={() => setSelectedId(null)}>Close profile</Button95><Button95 disabled={state.busy} onClick={() => { const id = selected.id; void controller.block(id).then(() => { if (controller.snapshot().blocked.some((p) => p.id === id)) setSelectedId(null); }); }}>Block {selected.name}</Button95></div>
        <p className="text-[var(--w95-muted)]">Blocking hides their card and refuses their requests on this device. It does not remove an existing friend or chat.</p>
      </section></Window>}
    </div>
  );
}
