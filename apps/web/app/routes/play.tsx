import { useEffect, useState, type ComponentType } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { promptOfDay } from "@veil/features";
import { Bingo, ColorHunt, MatchingPairs, Passport, QuestionDeck } from "~/components/play/games";
import { Booth, Collage, ErrorMeme, MonthInPhotos, Polaroid, Postcard, TradingCard } from "~/components/play/makers";
import { Button95 } from "~/ui95/Button95";
import { Window } from "~/ui95/Window";

export function meta() {
  return [{ title: "Play — Everybody is Cool" }];
}

interface Activity { id: string; name: string; blurb: string; group: string; screen: ComponentType }

const ACTIVITIES: Activity[] = [
  { id: "postcard", group: "Make and share", name: "Postcard maker", blurb: "Your photo, a message and a stamp.", screen: Postcard },
  { id: "polaroid", group: "Make and share", name: "Polaroid", blurb: "White frame and a handwritten caption.", screen: Polaroid },
  { id: "booth", group: "Make and share", name: "Photo booth strip", blurb: "Four photos, one strip.", screen: Booth },
  { id: "collage", group: "Make and share", name: "Collage", blurb: "Two to six photos together.", screen: Collage },
  { id: "month", group: "Make and share", name: "Month in photos", blurb: "A contact sheet of this month.", screen: MonthInPhotos },
  { id: "error-meme", group: "Make and share", name: "Error message memes", blurb: "A Windows pop-up over your photo.", screen: ErrorMeme },
  { id: "bingo", group: "Photo games", name: "Photo bingo", blurb: "Snap your way to three in a row.", screen: Bingo },
  { id: "color-hunt", group: "Photo games", name: "Color hunt", blurb: "Find today's color.", screen: ColorHunt },
  { id: "pairs", group: "Photo games", name: "Matching pairs", blurb: "Memory game made of your photos.", screen: MatchingPairs },
  { id: "deck", group: "Get to know each other", name: "Question deck", blurb: "Silly to deeper, for the same room.", screen: QuestionDeck },
  { id: "trading-card", group: "Get to know each other", name: "Trading card", blurb: "You, as a collectible.", screen: TradingCard },
  { id: "passport", group: "Get to know each other", name: "Friend passport", blurb: "Private stamps with each friend.", screen: Passport },
];

export default function Play() {
  const { game } = useParams();
  const activity = ACTIVITIES.find((entry) => entry.id === game);
  if (game && !activity) {
    return (
      <Window title="Play">
        <p className="text-[12px]">There is no game by that name. <Link to="/tools/play" className="text-[var(--w95-link)] underline">See all games</Link></p>
      </Window>
    );
  }
  if (!activity) return <Hub />;
  const Screen = activity.screen;
  return (
    <div className="mx-auto w-full max-w-[640px]">
      <Window title={activity.name}>
        <div className="flex flex-col gap-2 text-[12px]">
          <Link to="/tools/play" className="text-[var(--w95-link)] underline">‹ All games</Link>
          {/* Keyed so one activity's photos never carry into the next. */}
          <Screen key={activity.id} />
        </div>
      </Window>
    </div>
  );
}

function Hub() {
  const navigate = useNavigate();
  const [prompt, setPrompt] = useState(() => promptOfDay(new Date()));
  // A hub left open past midnight, or brought back from the background, shows today's prompt.
  useEffect(() => {
    const refresh = () => setPrompt(promptOfDay(new Date()));
    const timer = window.setInterval(refresh, 30_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  const groups = [...new Set(ACTIVITIES.map((entry) => entry.group))];
  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col gap-2">
      <Window title="Photo of the day">
        <div className="flex flex-col items-start gap-2 text-[12px]">
          <p>Everyone gets the same one today:</p>
          <p className="text-[18px] font-bold">{prompt}</p>
          <Button95 onClick={() => navigate("/compose", { state: { title: prompt } })}>📷 Post yours</Button95>
        </div>
      </Window>
      <Window title="Play">
        <div className="flex flex-col gap-2 text-[12px]">
          {groups.map((group) => (
            <section key={group} aria-label={group}>
              <h2 className="font-bold">{group}</h2>
              <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                {ACTIVITIES.filter((entry) => entry.group === group).map((entry) => (
                  <li key={entry.id} className="bg-white px-1.5 py-1">
                    <Link to={`/tools/play/${entry.id}`} className="font-bold text-[var(--w95-link)] underline">{entry.name}</Link>
                    <span className="text-[var(--w95-muted)]"> — {entry.blurb}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <p className="text-[11px] text-[var(--w95-muted)]">
            Also new: after you post a photo the app asks who it is for, and an empty chat suggests ways to say hello.
          </p>
        </div>
      </Window>
    </div>
  );
}
