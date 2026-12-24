"use client";

import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import type { Letter, Shape } from "@/lib/types";
import { LetterArt } from "./letter-grid";

type Props = {
  picked: Letter[];
  shapes: Shape[];
  canJoin: boolean;
  onJoin: () => void;
  onSplit: () => void;
  onSkip: (skipped: boolean) => void;
  onClear: () => void;
};

const spring = { type: "spring", stiffness: 420, damping: 30 } as const;

export function SelectionBar({ picked, shapes, canJoin, onJoin, onSplit, onSkip, onClear }: Props) {
  const stack = picked.slice(-4);
  return (
    <AnimatePresence>
      {picked.length > 0 && (
        <m.div
          className="bar"
          role="toolbar"
          aria-label="Selected letters"
          initial={{ y: 90, x: "-50%", opacity: 0 }}
          animate={{ y: 0, x: "-50%", opacity: 1 }}
          exit={{ y: 90, x: "-50%", opacity: 0 }}
          transition={spring}
        >
          <div className="stack" aria-hidden="true">
            <AnimatePresence initial={false}>
              {stack.map((letter, index) => (
                <m.span
                  key={letter.id}
                  initial={{ y: -26, opacity: 0, rotate: 0 }}
                  animate={{ y: 0, x: index * 11, opacity: 1, rotate: (index - (stack.length - 1) / 2) * 7 }}
                  exit={{ y: 20, opacity: 0 }}
                  transition={spring}
                >
                  <LetterArt letter={letter} shapes={shapes} />
                </m.span>
              ))}
            </AnimatePresence>
          </div>
          <b role="status">{picked.length} selected</b>
          {canJoin && <button onClick={onJoin}>Join</button>}
          {picked.some((letter) => letter.shapes.length > 1) && <button onClick={onSplit}>Split</button>}
          {picked.some((letter) => !letter.skipped) ? (
            <button onClick={() => onSkip(true)}>Leave out</button>
          ) : (
            <button onClick={() => onSkip(false)}>Bring back</button>
          )}
          <button onClick={onClear} aria-label="Clear selection">
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3 3l10 10M13 3L3 13" />
            </svg>
          </button>
        </m.div>
      )}
    </AnimatePresence>
  );
}
