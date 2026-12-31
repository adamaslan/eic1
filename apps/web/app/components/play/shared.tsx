import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import type { Item } from "@veil/core";
import { saveComposedItem, useVaultItems } from "@veil/features";
import { Button95 } from "~/ui95/Button95";
import { compressImage } from "~/platform/media";
import { canvasBlob, sharePicture, type Picture } from "~/platform/photo-maker";
import { useMediaUri } from "~/platform/use-media-uri";
import { useSessionStore } from "~/platform/session";
import { newItemId } from "~/platform/vault-service";

export const FIELD = "w-full bg-white px-1.5 py-1 text-[12px] text-[var(--w95-ink)] outline-none";
export const HINT = "text-[11px] text-[var(--w95-muted)]";

export interface Chosen {
  key: string;
  name: string;
  url: string;
  picture: Picture;
}

/** Photos picked from this device or from my own posts. Nothing is uploaded or saved by picking. */
export function usePictures(max: number) {
  const [chosen, setChosen] = useState<Chosen[]>([]);
  const [error, setError] = useState<string | null>(null);
  // Counts every change, so a preview made from earlier photos is never offered as current.
  const [revision, setRevision] = useState(0);
  const held = useRef<Chosen[]>([]);
  // The newest load asked for per key; an older one that finishes late is dropped.
  const wanted = useRef(new Map<string, { ticket: number; key: string }>());
  const tickets = useRef(0);
  const alive = useRef(true);

  // A photo that leaves the list (removed, replaced or pushed out) is released.
  useEffect(() => {
    for (const entry of held.current) if (!chosen.includes(entry)) release(entry);
    held.current = chosen;
  }, [chosen]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      held.current.forEach(release);
    };
  }, []);

  // A one-photo maker has a single slot, so any newer pick supersedes an older one.
  const slot = (key: string) => (max === 1 ? "only" : key);

  // The source may still have to be read; the slot is claimed now, when the pick is made.
  async function add(source: Blob | (() => Promise<Blob | null>), name: string, key: string = `${name}-${Math.random()}`) {
    setError(null);
    const ticket = ++tickets.current;
    const earlier = wanted.current.get(slot(key));
    wanted.current.set(slot(key), { ticket, key });
    const stale = () => !alive.current || wanted.current.get(slot(key))?.ticket !== ticket;
    try {
      const blob = typeof source === "function" ? await source() : source;
      if (!blob) {
        // Nothing to show, so this pick must not cancel an earlier one still loading.
        if (!stale() && earlier) wanted.current.set(slot(key), earlier);
        return;
      }
      const picture = await createImageBitmap(blob);
      if (stale()) return picture.close();
      const entry = { key, name, url: URL.createObjectURL(blob), picture };
      // Picking past the limit replaces the oldest, so a one-photo maker just swaps.
      setChosen((current) => [...current.filter((old) => old.key !== key), entry].slice(-max));
      setRevision((value) => value + 1);
    } catch {
      setError(`${name} could not be opened as a picture.`);
    }
  }

  const remove = (key: string) => {
    // Only cancel a load of the photo being removed, not a different one on its way.
    if (wanted.current.get(slot(key))?.key === key) wanted.current.delete(slot(key));
    setChosen((current) => current.filter((entry) => entry.key !== key));
    setRevision((value) => value + 1);
  };
  return { chosen, add, remove, error, revision };
}

function release(entry: Chosen) {
  URL.revokeObjectURL(entry.url);
  entry.picture.close();
}

export function PhotoPicker({ pictures, max }: { pictures: ReturnType<typeof usePictures>; max: number }) {
  const vault = useSessionStore((state) => state.vault);
  const { state } = useVaultItems(vault);
  const input = useRef<HTMLInputElement>(null);
  const mine = state.status === "ready" ? state.items.filter((item) => item.authorId === null && item.mediaIds.length > 0) : [];

  async function fromPost(item: Item) {
    await pictures.add(async () => {
      const bytes = await vault?.getRecord(item.mediaIds[0]!);
      return bytes ? new Blob([bytes], { type: item.mediaMime }) : null;
    }, item.title);
  }

  return (
    <div className="flex flex-col gap-1">
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple={max > 1}
        hidden
        aria-label="Choose photos"
        onChange={async (event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          for (const file of files) await pictures.add(file, file.name);
        }}
      />
      <div>
        <Button95 onClick={() => input.current?.click()}>{max > 1 ? "Add photos…" : "Choose a photo…"}</Button95>
      </div>
      {mine.length > 0 && (
        <details>
          <summary className="cursor-pointer">Or use one of my posts</summary>
          <ul className="flex flex-wrap gap-1 pt-1">
            {mine.slice(0, 24).map((item) => (
              <li key={item.id}>
                <Thumb item={item} onPick={() => void fromPost(item)} />
              </li>
            ))}
          </ul>
        </details>
      )}
      {pictures.chosen.length > 0 && (
        <ul className="flex flex-wrap gap-1" aria-label="Chosen photos">
          {pictures.chosen.map((entry) => (
            <li key={entry.key} className="relative">
              <img src={entry.url} alt={entry.name} className="h-16 w-16 object-cover" />
              <button
                type="button"
                aria-label={`Remove ${entry.name}`}
                className="absolute top-0 right-0 min-h-[24px] min-w-[24px] cursor-pointer bg-white text-black"
                onClick={() => pictures.remove(entry.key)}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      {pictures.error && <p role="alert" className="text-[#800000]">{pictures.error}</p>}
    </div>
  );
}

function Thumb({ item, onPick }: { item: Item; onPick: () => void }) {
  const vault = useSessionStore((state) => state.vault);
  const uri = useMediaUri(vault, item.thumbId, item.mediaMime);
  return (
    <button type="button" aria-label={`Use ${item.title}`} onClick={onPick} className="h-14 w-14 cursor-pointer bg-white">
      {uri ? <img src={uri} alt="" className="h-full w-full object-cover" /> : <span className="text-[10px]">{item.title.slice(0, 8)}</span>}
    </button>
  );
}

/** Make the picture, show it, then let the person choose: share it, or keep it as a private post. */
export function Result({ title, ready, make, resetKey }: { title: string; ready: boolean; make: () => HTMLCanvasElement; resetKey: string }) {
  const vault = useSessionStore((state) => state.vault);
  const [made, setMade] = useState<{ blob: Blob; url: string; key: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // Remembers which preview was saved, so a save that finishes late cannot mark a newer one.
  const [saved, setSaved] = useState<{ id: string; url: string } | null>(null);
  const alive = useRef(true);
  const [busy, setBusy] = useState(false);
  // A changed photo or caption makes the old preview wrong, so it stops being offered.
  const current = made && made.key === resetKey ? made : null;

  const savedId = current && saved?.url === current.url ? saved.id : null;

  useEffect(() => () => { if (made) URL.revokeObjectURL(made.url); }, [made]);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  async function build() {
    setNote(null);
    try {
      const blob = await canvasBlob(make());
      // Left the screen while drawing: no cleanup would ever revoke a new URL.
      if (!alive.current) return;
      setMade({ blob, url: URL.createObjectURL(blob), key: resetKey });
    } catch (caught) {
      setNote(caught instanceof Error ? caught.message : "The picture could not be made.");
    }
  }

  async function save() {
    if (!vault || !current || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const image = await compressImage(new File([current.blob], "play.png", { type: "image/png" }));
      const item = await saveComposedItem(
        vault,
        { type: "photo", title, category: "general", priceCents: null, description: "", visibility: "private" },
        [image],
        { newId: newItemId, now: new Date() },
      );
      setSaved({ id: item.id, url: current.url });
    } catch {
      setNote("The post could not be saved. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    if (!current) return;
    const outcome = await sharePicture(current.blob, "eic-picture.png", title);
    setNote(outcome === "shared" ? "Shared." : outcome === "cancelled" ? "Share cancelled." : "Downloaded. Send it to whoever you like.");
  }

  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button95 onClick={() => void build()} disabled={!ready}>Make picture</Button95>
      </div>
      {current && (
        <>
          <img src={current.url} alt={`${title} preview`} className="max-h-[60vh] w-full object-contain" />
          <div className="flex flex-wrap gap-2">
            <Button95 onClick={() => void share()}>↗ Share picture</Button95>
            <Button95 onClick={() => void save()} disabled={busy || savedId !== null}>Save as a private post</Button95>
          </div>
          <p className={HINT}>A shared picture is not encrypted: anyone who gets it can see it.</p>
        </>
      )}
      {savedId && <p role="status">Saved to your posts. <Link to={`/item/${savedId}`} className="text-[var(--w95-link)] underline">Open it</Link></p>}
      {note && <p role="status">{note}</p>}
    </div>
  );
}
