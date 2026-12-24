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
  names: Map<string, string>;
  selected: Set<string>;
  onToggle: (id: string) => void;
};

export function LetterGrid({ letters, shapes, names, selected, onToggle }: Props) {
  return (
    <ul className="letters">
      <AnimatePresence mode="popLayout">
        {letters.map((letter, index) => {
          const name = names.get(letter.id);
          return (
            <m.li
              key={letter.id}
              layout="position"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.7 }}
              transition={{ type: "spring", stiffness: 480, damping: 32 }}
            >
              <button
                type="button"
                aria-pressed={selected.has(letter.id)}
                aria-label={`Letter ${index + 1}${letter.skipped ? ", left out" : name ? `, ${name}` : ", no character yet"}`}
                data-skipped={letter.skipped || undefined}
                onClick={() => onToggle(letter.id)}
              >
                <LetterArt letter={letter} shapes={shapes} />
                <span>{letter.skipped ? "Left out" : (name ?? "–")}</span>
              </button>
            </m.li>
          );
        })}
      </AnimatePresence>
    </ul>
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
