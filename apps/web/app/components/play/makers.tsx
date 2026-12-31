import { useRef, useState, type ReactNode } from "react";
import { useVaultItems, PROFILE_AVATARS } from "@veil/features";
import { drawBooth, drawErrorMeme, drawGrid, drawPolaroid, drawPostcard, drawTradingCard } from "~/platform/photo-maker";
import { useSessionStore } from "~/platform/session";
import { useSocial } from "~/platform/use-social";
import { FIELD, HINT, PhotoPicker, Result, usePictures } from "./shared";

function TextField({ label, value, onChange, max }: { label: string; value: string; onChange: (value: string) => void; max: number }) {
  return (
    <label className="flex flex-col gap-0.5">
      <span className="font-bold">{label}</span>
      <input className={FIELD} value={value} maxLength={max} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

const keyOf = (...parts: (string | number)[]) => JSON.stringify(parts);

function Frame({ intro, children }: { intro: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <p>{intro}</p>
      {children}
    </div>
  );
}

export function Postcard() {
  const vault = useSessionStore((state) => state.vault);
  const { settings } = useSocial(vault);
  const pictures = usePictures(1);
  const [message, setMessage] = useState("");
  const photo = pictures.chosen[0];
  return (
    <Frame intro="Your photo on the front, a few words and a stamp underneath.">
      <PhotoPicker pictures={pictures} max={1} />
      <TextField label="Message" value={message} onChange={setMessage} max={240} />
      <Result title="Postcard" ready={!!photo} resetKey={keyOf(photo?.key ?? "", message, settings.handle ?? "")} make={() => drawPostcard(photo!.picture, message, settings.handle ?? "")} />
    </Frame>
  );
}

export function Polaroid() {
  const pictures = usePictures(1);
  const [caption, setCaption] = useState("");
  const photo = pictures.chosen[0];
  return (
    <Frame intro="A white frame, a handwritten caption and a slight tilt.">
      <PhotoPicker pictures={pictures} max={1} />
      <TextField label="Caption" value={caption} onChange={setCaption} max={60} />
      <Result title="Polaroid" ready={!!photo} resetKey={keyOf(photo?.key ?? "", caption)} make={() => drawPolaroid(photo!.picture, caption)} />
    </Frame>
  );
}

export function Booth() {
  const pictures = usePictures(4);
  const [caption, setCaption] = useState("");
  return (
    <Frame intro="Four photos in one strip. With fewer than four, they repeat.">
      <PhotoPicker pictures={pictures} max={4} />
      <TextField label="Caption" value={caption} onChange={setCaption} max={30} />
      <Result
        title="Photo booth strip"
        ready={pictures.chosen.length > 0}
        resetKey={keyOf(...pictures.chosen.map((entry) => entry.key), caption)}
        make={() => drawBooth(pictures.chosen.map((entry) => entry.picture), caption)}
      />
    </Frame>
  );
}

export function Collage() {
  const pictures = usePictures(6);
  const [columns, setColumns] = useState(2);
  return (
    <Frame intro="Two to six photos in one picture.">
      <PhotoPicker pictures={pictures} max={6} />
      <fieldset className="flex gap-3">
        <legend className="font-bold">Across</legend>
        {[1, 2, 3].map((value) => (
          <label key={value} className="flex items-center gap-1">
            <input type="radio" name="collage-columns" checked={columns === value} onChange={() => setColumns(value)} />
            {value}
          </label>
        ))}
      </fieldset>
      <Result
        title="Collage"
        ready={pictures.chosen.length >= 2}
        resetKey={keyOf(...pictures.chosen.map((entry) => entry.key), columns)}
        make={() => drawGrid(pictures.chosen.map((entry) => entry.picture), "", columns, 500)}
      />
    </Frame>
  );
}

export function MonthInPhotos() {
  const vault = useSessionStore((state) => state.vault);
  const { state } = useVaultItems(vault);
  const pictures = usePictures(24);
  // The tick shows at once; the photo behind it takes a moment to decrypt.
  const [ticked, setTicked] = useState<string[]>([]);
  const included = pictures.chosen.filter((entry) => ticked.includes(entry.key));
  const now = new Date();
  const month = now.toLocaleDateString([], { month: "long", year: "numeric" });
  const posts = state.status === "ready"
    ? state.items.filter((item) => {
        const made = new Date(item.createdAt);
        return item.authorId === null && item.mediaIds.length > 0 && made.getMonth() === now.getMonth() && made.getFullYear() === now.getFullYear();
      }).slice(0, 24)
    : [];

  return (
    <Frame intro={`A contact sheet of ${month}. Tick only what you want in it.`}>
      {posts.length === 0 && <p>No photo posts yet this month.</p>}
      <ul className="flex flex-col gap-1">
        {posts.map((item) => (
          <li key={item.id}>
            <label className="flex min-h-[32px] items-center gap-1">
              <input
                type="checkbox"
                checked={ticked.includes(item.id)}
                onChange={async (event) => {
                  const on = event.target.checked;
                  setTicked((current) => (on ? [...current, item.id] : current.filter((id) => id !== item.id)));
                  if (!on) return pictures.remove(item.id);
                  // Already loaded from an earlier tick that was undone before it finished.
                  if (pictures.chosen.some((entry) => entry.key === item.id)) return;
                  await pictures.add(async () => {
                    const bytes = await vault?.getRecord(item.mediaIds[0]!);
                    return bytes ? new Blob([bytes], { type: item.mediaMime }) : null;
                  }, item.title, item.id);
                }}
              />
              {item.title}
            </label>
          </li>
        ))}
      </ul>
      <Result
        title={`My ${month}`}
        ready={ticked.length > 0 && included.length === ticked.length}
        resetKey={keyOf(...included.map((entry) => entry.key))}
        make={() => drawGrid(included.map((entry) => entry.picture), month, Math.min(4, included.length), 360)}
      />
    </Frame>
  );
}

export function ErrorMeme() {
  const pictures = usePictures(1);
  const [message, setMessage] = useState("");
  const photo = pictures.chosen[0];
  return (
    <Frame intro="Your photo has performed an illegal operation.">
      <PhotoPicker pictures={pictures} max={1} />
      <TextField label="Error message" value={message} onChange={setMessage} max={110} />
      <Result title="Error message" ready={!!photo} resetKey={keyOf(photo?.key ?? "", message)} make={() => drawErrorMeme(photo!.picture, message)} />
    </Frame>
  );
}

export function TradingCard() {
  const vault = useSessionStore((state) => state.vault);
  const { settings } = useSocial(vault);
  const [avatarId, setAvatarId] = useState<string>(PROFILE_AVATARS[0].id);
  const [facts, setFacts] = useState(["", "", ""]);
  const art = usePictures(1);
  const [loadedId, setLoadedId] = useState<string | null>(null);

  const latest = useRef(avatarId);

  async function choose(id: string) {
    latest.current = id;
    setAvatarId(id);
    const avatar = PROFILE_AVATARS.find((entry) => entry.id === id)!;
    const blob = await (await fetch(`data:image/png;base64,${avatar.data}`)).blob();
    if (latest.current !== id) return;
    await art.add(blob, avatar.label, id);
    if (latest.current === id) setLoadedId(id);
  }

  return (
    <Frame intro="You, as a collectible. Three fun facts.">
      <fieldset className="flex flex-wrap gap-1">
        <legend className="font-bold">Pick your face</legend>
        {PROFILE_AVATARS.map((avatar) => (
          <button
            key={avatar.id}
            type="button"
            aria-label={avatar.label}
            aria-pressed={loadedId === avatar.id}
            onClick={() => void choose(avatar.id)}
            className={`cursor-pointer bg-white p-0.5 ${loadedId === avatar.id ? "outline-2 outline-[#000080]" : ""}`}
          >
            <img src={`data:image/png;base64,${avatar.data}`} alt="" width={44} height={44} />
          </button>
        ))}
      </fieldset>
      {facts.map((fact, index) => (
        <TextField key={index} label={`Fact ${index + 1}`} value={fact} max={70} onChange={(value) => setFacts((current) => current.map((old, i) => (i === index ? value : old)))} />
      ))}
      {!settings.handle && <p className={HINT}>Your card says @me until you choose a handle in Connections.</p>}
      <Result
        title="Trading card"
        ready={art.chosen[0]?.key === avatarId}
        resetKey={keyOf(avatarId, settings.handle ?? "me", ...facts)}
        make={() => drawTradingCard(art.chosen[0]!.picture, settings.handle ?? "me", facts)}
      />
    </Frame>
  );
}
