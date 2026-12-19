import { POSITIVE_WORDS } from "@veil/features";
import { Window } from "~/ui95/Window";

export function meta() {
  return [{ title: "Positive word graphs — Everybody is Cool" }];
}

const SIZE = 320;
const CENTER = SIZE / 2;
const RADIUS = 115;

/** One letter as a hub with its words around it. Positions are fixed, so the page needs no script. */
function LetterGraph({ letter, words }: { letter: string; words: readonly string[] }) {
  return (
    <svg role="img" aria-label={`Positive words starting with ${letter}: ${words.join(", ")}`} viewBox={`0 0 ${SIZE} ${SIZE}`} className="w-full max-w-[320px]">
      {words.map((word, index) => {
        const angle = (index / words.length) * Math.PI * 2 - Math.PI / 2;
        const x = CENTER + Math.cos(angle) * RADIUS;
        const y = CENTER + Math.sin(angle) * RADIUS;
        return (
          <g key={word}>
            <line x1={CENTER} y1={CENTER} x2={x} y2={y} stroke="#000080" strokeWidth={1} />
            <text x={x} y={y} textAnchor="middle" dominantBaseline="middle" fontSize={13} fill="#000" stroke="#c0c0c0" strokeWidth={6} paintOrder="stroke">{word}</text>
          </g>
        );
      })}
      <circle cx={CENTER} cy={CENTER} r={26} fill="#c0c0c0" stroke="#000" strokeWidth={2} />
      <text x={CENTER} y={CENTER} textAnchor="middle" dominantBaseline="middle" fontSize={24} fontWeight="bold" fill="#000">{letter}</text>
    </svg>
  );
}

export default function WordGraphs() {
  return (
    <div className="mx-auto flex w-full max-w-[960px] flex-col gap-3">
      <Window title="Positive word graphs">
        <p className="text-[12px]">Positive words, one graph per letter. More letters will follow.</p>
        <div className="mt-2 flex flex-wrap gap-4">
          {Object.entries(POSITIVE_WORDS).map(([letter, words]) => (
            <LetterGraph key={letter} letter={letter} words={words} />
          ))}
        </div>
      </Window>
    </div>
  );
}
