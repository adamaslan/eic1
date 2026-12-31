import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import type { ChatMessage } from "@veil/features";
import {
  QUESTION_DECK, bingoCard, colorMatchPercent, colorOfDay, dayIndex, listAllChatMessages, passportStamps,
  shuffle, useVaultItems, PROFILE_AVATARS, type DeckMood,
} from "@veil/features";
import { Button95 } from "~/ui95/Button95";
import { drawGrid, samplePixels } from "~/platform/photo-maker";
import { RELAY_APPLIED_EVENT } from "~/platform/relay-background";
import { useSessionStore } from "~/platform/session";
import { useSocial } from "~/platform/use-social";
import { useMediaUri } from "~/platform/use-media-uri";
import { HINT, PhotoPicker, Result, usePictures } from "./shared";

export function Bingo() {
  const [seed, setSeed] = useState(() => dayIndex(new Date()));
  return <BingoBoard key={seed} seed={seed} onNewCard={() => setSeed((value) => value + 1)} />;
}

function BingoBoard({ seed, onNewCard }: { seed: number; onNewCard: () => void }) {
  const squares = useMemo(() => bingoCard(seed), [seed]);
  const pictures = usePictures(9);
  const filled = squares.map((_, index) => pictures.chosen.find((entry) => entry.key === String(index)));
  const count = filled.filter(Boolean).length;
  const bingo = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]]
    .some((line) => line.every((index) => filled[index]));

  return (
    <div className="flex flex-col gap-2">
      <p>Fill squares with photos. Three in a row is bingo. The card lasts while this screen is open.</p>
      <ul className="grid max-w-[360px] grid-cols-3 gap-1">
        {squares.map((square, index) => (
          <li key={square}>
            <label className="relative flex aspect-square cursor-pointer items-center justify-center bg-white p-1 text-center text-black focus-within:outline-2">
              {filled[index] && <img src={filled[index].url} alt="" className="absolute inset-0 h-full w-full object-cover" />}
              <span className={filled[index] ? "relative self-end bg-black/60 px-1 text-[10px] text-white" : ""}>{square}</span>
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                aria-label={`Photo for ${square}`}
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  pictures.remove(String(index));
                  await pictures.add(file, square, String(index));
                }}
              />
            </label>
          </li>
        ))}
      </ul>
      <p role="status">{bingo ? "BINGO! 🎉" : `${count} of 9 filled.`}</p>
      {pictures.error && <p role="alert" className="text-[#800000]">{pictures.error}</p>}
      <div><Button95 onClick={onNewCard}>New card</Button95></div>
      <Result
        title="Photo bingo"
        ready={count > 0}
        resetKey={String(pictures.revision)}
        make={() => drawGrid(filled.map((entry) => entry?.picture), bingo ? "BINGO!" : "Photo bingo", 3, 340, squares)}
      />
    </div>
  );
}

export function ColorHunt() {
  const color = colorOfDay(new Date());
  const pictures = usePictures(1);
  const photo = pictures.chosen[0];
  const percent = photo ? colorMatchPercent(samplePixels(photo.picture), color.hue) : null;
  return (
    <div className="flex flex-col gap-2">
      <p className="flex items-center gap-2">
        <span aria-hidden="true" className="inline-block h-8 w-8 border border-black" style={{ background: color.hex }} />
        <span>Today, find something <b>{color.name}</b>.</span>
      </p>
      <PhotoPicker pictures={pictures} max={1} />
      {percent !== null && (
        <p role="status">
          {percent}% of your photo is {color.name}. {percent >= 40 ? "Magnificent find!" : percent >= 12 ? "Nice spot." : "Get closer, or try another."}
        </p>
      )}
    </div>
  );
}

const CARD_BACK = "✦";

export function MatchingPairs() {
  const vault = useSessionStore((state) => state.vault);
  const { state } = useVaultItems(vault);
  const [round, setRound] = useState(1);
  const posts = state.status === "ready" ? state.items.filter((item) => item.thumbId) : [];
  const usePosts = posts.length >= 2;
  const faces = usePosts
    ? posts.slice(0, 8).map((item) => ({ id: item.id, label: item.title, thumbId: item.thumbId!, mime: item.mediaMime, src: null as string | null }))
    : PROFILE_AVATARS.slice(0, 8).map((avatar) => ({ id: avatar.id, label: avatar.label, thumbId: null as string | null, mime: "image/png", src: `data:image/png;base64,${avatar.data}` as string | null }));
  if (state.status === "loading") return <p>Loading…</p>;
  return (
    <div className="flex flex-col gap-2">
      <p>Flip two cards at a time. Pass the device around to play together.</p>
      {!usePosts && <p className={HINT}>Using the drawn avatars until you have two photo posts.</p>}
      <Board key={`${round}-${faces.map((face) => face.id).join()}`} faces={faces} seed={round * 7919 + faces.length} />
      <div><Button95 onClick={() => setRound((value) => value + 1)}>Shuffle again</Button95></div>
    </div>
  );
}

interface Face { id: string; label: string; thumbId: string | null; mime: string; src: string | null }

function Board({ faces, seed }: { faces: Face[]; seed: number }) {
  const cards = useMemo(() => shuffle([...faces, ...faces].map((face, index) => ({ face: face.id, key: index })), seed), [faces.length, seed]); // eslint-disable-line react-hooks/exhaustive-deps
  const [open, setOpen] = useState<number[]>([]);
  const [found, setFound] = useState<string[]>([]);
  const [turns, setTurns] = useState(0);

  useEffect(() => {
    if (open.length !== 2) return;
    const timer = window.setTimeout(() => setOpen([]), 900);
    return () => window.clearTimeout(timer);
  }, [open]);

  function flip(position: number) {
    if (open.length === 2 || open.includes(position) || found.includes(cards[position]!.face)) return;
    const next = [...open, position];
    if (next.length === 2) {
      setTurns((value) => value + 1);
      if (cards[next[0]!]!.face === cards[position]!.face) {
        setFound((value) => [...value, cards[position]!.face]);
        setOpen([]);
        return;
      }
    }
    setOpen(next);
  }

  return (
    <>
      <ul className="grid max-w-[360px] grid-cols-4 gap-1">
        {cards.map((card, position) => {
          const face = faces.find((entry) => entry.id === card.face)!;
          const shown = open.includes(position) || found.includes(card.face);
          return (
            <li key={card.key}>
              <button
                type="button"
                onClick={() => flip(position)}
                aria-label={shown ? `Card ${position + 1}: ${face.label}` : `Card ${position + 1}, face down`}
                className="flex aspect-square w-full cursor-pointer items-center justify-center bg-white text-[20px] text-[#000080]"
              >
                {shown ? <FaceImage face={face} /> : CARD_BACK}
              </button>
            </li>
          );
        })}
      </ul>
      <p role="status">{found.length === faces.length ? `All pairs found in ${turns} turns! 🎉` : `${found.length} of ${faces.length} pairs · ${turns} turns`}</p>
    </>
  );
}

function FaceImage({ face }: { face: Face }) {
  const vault = useSessionStore((state) => state.vault);
  const uri = useMediaUri(vault, face.thumbId, face.mime);
  const src = face.src ?? uri;
  return src ? <img src={src} alt="" className="h-full w-full object-cover" /> : null;
}

const MOODS: { id: DeckMood; label: string }[] = [
  { id: "silly", label: "Silly" },
  { id: "warm", label: "Warm" },
  { id: "deeper", label: "Deeper" },
];

export function QuestionDeck() {
  const [mood, setMood] = useState<DeckMood>("silly");
  const [seed] = useState(() => Date.now() % 100_000);
  const [index, setIndex] = useState(0);
  const cards = useMemo(() => shuffle(QUESTION_DECK[mood], seed), [mood, seed]);
  return (
    <div className="flex flex-col gap-2">
      <p>For people in the same room. Take turns. Skipping is always fine.</p>
      <div className="flex flex-wrap gap-1" role="group" aria-label="Mood">
        {MOODS.map((entry) => (
          <Button95 key={entry.id} pressed={mood === entry.id} onClick={() => { setMood(entry.id); setIndex(0); }}>{entry.label}</Button95>
        ))}
      </div>
      <p role="status" className="bg-white px-3 py-8 text-center text-[18px] font-bold text-black">{cards[index % cards.length]}</p>
      <p className={HINT}>Card {(index % cards.length) + 1} of {cards.length}</p>
      <div><Button95 onClick={() => setIndex((value) => value + 1)}>Next card</Button95></div>
    </div>
  );
}

export function Passport() {
  const vault = useSessionStore((state) => state.vault);
  const social = useSocial(vault);
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [error, setError] = useState(false);
  // Bumped when the background relay saves something, so a reply that just arrived gets its stamp.
  const [arrivals, setArrivals] = useState(0);
  const { refresh } = social;
  useEffect(() => {
    const onApplied = () => {
      setArrivals((value) => value + 1);
      refresh();
    };
    window.addEventListener(RELAY_APPLIED_EVENT, onApplied);
    return () => window.removeEventListener(RELAY_APPLIED_EVENT, onApplied);
  }, [refresh]);
  useEffect(() => {
    if (!vault) return;
    let cancelled = false;
    listAllChatMessages(vault)
      .then((all) => {
        if (cancelled) return;
        setMessages(all);
        setError(false);
      })
      .catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; };
  }, [vault, arrivals]);

  if (error) return <p role="alert" className="text-[#800000]">Your messages could not be read, so stamps are not shown.</p>;
  if (social.items.status === "error") {
    return (
      <div className="flex flex-col items-start gap-2">
        <p role="alert" className="text-[#800000]">{social.items.message}</p>
        <Button95 onClick={social.refresh}>Try again</Button95>
      </div>
    );
  }
  if (messages === null || social.items.status !== "ready") return <p>Loading…</p>;
  const friends = social.connections.filter((connection) => !connection.hidden);
  const items = social.items.items;
  return (
    <div className="flex flex-col gap-2">
      <p>Private stamps for things you have done with each friend. Only you can see this.</p>
      {friends.length === 0 && <p>No friends yet. <Link to="/connections" className="text-[var(--w95-link)] underline">Add someone</Link> to start a page.</p>}
      {friends.map((friend) => {
        const stamps = passportStamps({ connectionId: friend.id, messages, items });
        return (
          <section key={friend.id} aria-label={`Passport page for @${friend.handle}`} className="bg-white p-2 text-black">
            <h3 className="font-bold">@{friend.nickname ?? friend.handle} · {stamps.filter((stamp) => stamp.earned).length} of {stamps.length}</h3>
            <ul className="grid grid-cols-2 gap-1 sm:grid-cols-4">
              {stamps.map((stamp) => (
                <li key={stamp.id} className={`border-2 border-dashed p-1 text-center ${stamp.earned ? "border-[#000080] font-bold" : "border-[#bbb] text-[#767676]"}`}>
                  {stamp.label}
                  <span className="block text-[10px] font-normal">{stamp.earned ? "Stamped" : stamp.how}</span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
