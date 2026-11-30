import { useState } from "react";
import type { FormEvent } from "react";
import { createRound, publicView, reveal, submitGuess, tally, createStory, nextPlayerId, submitTurn, finishStory } from "@veil/features";
import type { EmojiStory, TwoTruthsRound } from "@veil/features";
import { Button95 } from "~/ui95/Button95";
import { Window } from "~/ui95/Window";

export function meta() { return [{ title: "Games — Everybody is Cool" }]; }

const field = "w-full border border-[var(--w95-muted)] bg-white px-2 py-1 text-[12px]";
const initialNames = ["Alex", "Sam"];

export default function Games() {
  const [game, setGame] = useState<"menu" | "truths" | "story">("menu");
  const [names, setNames] = useState(initialNames);
  const [truths, setTruths] = useState(["", "", ""]);
  const [lie, setLie] = useState(0);
  const [round, setRound] = useState<TwoTruthsRound | null>(null);
  const [guess, setGuess] = useState<number | null>(null);
  const [guesser, setGuesser] = useState("");
  const [story, setStory] = useState<EmojiStory | null>(null);
  const [scene, setScene] = useState("");
  const [notice, setNotice] = useState("");

  function startTruths(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const clean = names.map((name) => name.trim()).filter(Boolean);
      if (new Set(clean).size < 2) throw new Error("Add at least two different player names to start a round.");
      const created = createRound({ id: crypto.randomUUID(), authorId: clean[0] || "Player 1", statements: truths, lieIndex: lie as 0 | 1 | 2, now: new Date() });
      setNames(clean.length ? clean : ["Player 1", "Player 2"]);
      setRound(created); setGuess(null); setGuesser(clean[1] || "Player 2"); setNotice("Pass the device around. The author keeps the lie private.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not start the round."); }
  }

  function startStory() {
    try {
      const players = names.map((name) => name.trim()).filter(Boolean);
      const people = players.length ? players : initialNames;
      setNames(people);
      setStory(createStory({ id: crypto.randomUUID(), hostId: people[0], players: people.slice(0, 6), now: new Date() }));
      setScene(""); setNotice("Take turns adding one emoji-only scene.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not start the story."); }
  }

  if (game === "menu") return <Window title="🎲 Games with friends"><div className="flex flex-col gap-3 text-[12px]"><p>Quick games for people sharing one screen. Nothing is sent or saved.</p><label className="flex flex-col gap-1">Players (comma separated)<input className={field} value={names.join(", ")} onChange={(e) => setNames(e.target.value.split(","))} /></label><div className="flex flex-wrap gap-2"><Button95 onClick={() => { setGame("truths"); setNotice(""); }}>Two truths and a lie</Button95><Button95 onClick={() => { setGame("story"); startStory(); }}>Emoji story relay</Button95></div><p className="text-[11px] text-[var(--w95-muted)]">Games run on this device. Share a screen and pass it to the next player; no account or network needed.</p></div></Window>;

  if (game === "truths") return <Window title="Two truths and a lie"><div className="flex flex-col gap-3 text-[12px]">
    {!round ? <form className="flex flex-col gap-2" onSubmit={startTruths}><p>Enter three statements, then choose which one is the lie. The answer stays hidden until you reveal it.</p>{truths.map((value, i) => <label key={i} className="flex flex-col gap-1">Statement {i + 1}<input required maxLength={160} className={field} value={value} onChange={(e) => setTruths(truths.map((item, j) => i === j ? e.target.value : item))} /></label>)}<label>Choose the lie <select className={field} value={lie} onChange={(e) => setLie(Number(e.target.value))}>{[0,1,2].map((n) => <option key={n} value={n}>Statement {n + 1}</option>)}</select></label><Button95 type="submit">Start round</Button95></form> : <>
      <p>Which one is the lie?</p><ol className="flex flex-col gap-2">{publicView(round).statements.map((statement, i) => <li key={i}><button className={`w-full border border-[var(--w95-muted)] bg-white p-2 text-left ${guess === i ? "font-bold ring-2 ring-[var(--w95-link)]" : ""}`} onClick={() => setGuess(i)}>{i + 1}. {statement}</button></li>)}</ol>
      {round.status === "collecting" ? <><label className="flex flex-col gap-1">Guessing player<select className={field} value={guesser} onChange={(e) => setGuesser(e.target.value)}>{names.filter((name) => name !== round.authorId).map((name) => <option key={name} value={name}>{name}</option>)}</select></label><div className="flex gap-2"><Button95 disabled={guess === null || !guesser} onClick={() => { try { setRound(submitGuess(round, guesser, guess as 0 | 1 | 2, new Date())); setGuess(null); setNotice(`${guesser}'s guess is in. Pass the device to another player.`); } catch (error) { setNotice(error instanceof Error ? error.message : "Could not save guess."); } }}>Lock in guess</Button95><Button95 disabled={Object.keys(round.guesses).length === 0} onClick={() => setRound(reveal(round, round.authorId, new Date()))}>Reveal answer</Button95></div><p>{Object.keys(round.guesses).length} guess{Object.keys(round.guesses).length === 1 ? "" : "es"} recorded. Guesses stay hidden until reveal.</p></> : <><p role="status">The lie was statement {round.lieIndex + 1}: {round.statements[round.lieIndex]}</p><p>{tally(round).correct} of {tally(round).guessers} guesses were correct.</p><Button95 onClick={() => { setRound(null); setGuess(null); setNotice(""); }}>Play again</Button95></>}
    </>}
    {notice && <p role="status">{notice}</p>}<Button95 onClick={() => { setGame("menu"); setRound(null); }}>Games menu</Button95>
  </div></Window>;

  const current = story && nextPlayerId(story);
  return <Window title="📖 Emoji story relay"><div className="flex flex-col gap-3 text-[12px]">
    {story && <><p>{story.status === "finished" ? "Story complete!" : `${current}'s turn · ${story.turns.length} of 12 scenes`}</p>{story.status === "finished" && <ol className="flex flex-wrap gap-2 text-3xl">{story.turns.map((turn) => <li key={turn.index} aria-label={`${turn.playerId}: ${turn.scene}`} title={turn.playerId}>{turn.scene}</li>)}</ol>}
      {story.status === "open" && <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); try { setStory(submitTurn(story, current!, scene, story.turns.length, new Date())); setScene(""); setNotice(""); } catch (error) { setNotice(error instanceof Error ? error.message : "Could not add scene."); } }}><input aria-label="Emoji scene" className={field} placeholder="Add up to 12 emoji" value={scene} onChange={(e) => setScene(e.target.value)} /><Button95 type="submit">Add scene</Button95></form>}
      {story.status === "open" && story.turns.length > 0 && <Button95 onClick={() => { try { setStory(finishStory(story, story.hostId, new Date())); } catch (error) { setNotice(error instanceof Error ? error.message : "Could not finish."); } }}>Finish story</Button95>}
    </>}
    {notice && <p role="status">{notice}</p>}<Button95 onClick={() => { setStory(null); setGame("menu"); setNotice(""); }}>Games menu</Button95>
  </div></Window>;
}
