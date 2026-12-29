"use client";

import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import type { Letter, Shape } from "@/lib/types";

/** Frame a letter using its whole row, so baselines line up between tiles. */
function frame(letter: Letter, shapes: Shape[]) {
  const own = letter.shapes.map((index) => shapes[index]);
  const row = shapes.filter((shape) => shape.row === own[0].row);
  const top = Math.min(...row.map((s) => s.y));
  const height = Math.max(...row.map((s) => s.y + s.h)) - top;
  const left = Math.min(...own.map((s) => s.x));
  const width = Math.max(...own.map((s) => s.x + s.w)) - left;
  const pad = height * 0.06;
  return `${left - pad} ${top - pad} ${width + pad * 2} ${height + pad * 2}`;
}

export function LetterArt({ letter, shapes }: { letter: Letter; shapes: Shape[] }) {
  return (
    <svg viewBox={frame(letter, shapes)} aria-hidden="true">
      {letter.shapes.map((index) => (
        <path key={index} d={shapes[index].path} />
      ))}
    </svg>
  );
}

type Props = {
  letters: Letter[];
  shapes: Shape[];
  selected: string | null;
  onSelect: (id: string | null) => void;
};

/** One group per row of the photo, so finding a letter here is the same as finding it there. */
export function LetterGrid({ letters, shapes, selected, onSelect }: Props) {
  const rows = new Map<number, Letter[]>();
  for (const letter of letters) {
    const row = shapes[letter.shapes[0]].row;
    rows.set(row, [...(rows.get(row) ?? []), letter]);
  }
  return (
    <div className="rows">
      {[...rows].map(([row, members], index) => (
        <ul className="letters" key={row} aria-label={`Row ${index + 1}`}>
          <AnimatePresence mode="popLayout" initial={false}>
            {members.map((letter) => {
              const doubtful = !letter.skipped && (!letter.char || !letter.sure);
              const note = letter.skipped ? ", left out" : !letter.char ? "no character yet" : doubtful ? ", check this" : "";
              return (
                <m.li
                  key={letter.id}
                  layout="position"
                  exit={{ opacity: 0, scale: 0.8 }}
                  transition={{ duration: 0.22, ease: [0.24, 1, 0.4, 1] }}
                >
                  <button
                    type="button"
                    id={`letter-${letter.id}`}
                    data-letter={letter.id}
                    aria-pressed={selected === letter.id}
                    aria-label={`${letter.char}${note}`}
                    data-skipped={letter.skipped || undefined}
                    data-check={doubtful || undefined}
                    onClick={() => onSelect(selected === letter.id ? null : letter.id)}
                  >
                    <LetterArt letter={letter} shapes={shapes} />
                    <span key={letter.char}>{letter.skipped ? "Out" : letter.char || "?"}</span>
                  </button>
                </m.li>
              );
            })}
          </AnimatePresence>
        </ul>
      ))}
    </div>
  );
}

export function LetterSkeleton() {
  return (
    <ul className="letters skeleton" aria-hidden="true">
      {Array.from({ length: 24 }, (_, index) => (
        <li key={index} style={{ animationDelay: `${index * 45}ms` }} />
      ))}
    </ul>
  );
}
