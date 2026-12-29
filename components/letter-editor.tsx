"use client";

import { useEffect, useRef } from "react";
import type { Letter, Shape } from "@/lib/types";
import { LetterArt } from "./letter-grid";

type Props = {
  letter: Letter;
  shapes: Shape[];
  repeated: boolean;
  onRename: (char: string) => void;
  onJoin?: () => void;
  onSplit?: () => void;
  onSkip: () => void;
  onClose: () => void;
};

/** Everything that can be done to one letter. Typing a character is enough: it saves and moves on. */
export function LetterEditor({ letter, shapes, repeated, onRename, onJoin, onSplit, onSkip, onClose }: Props) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // On a phone this would throw up the keyboard before anyone asked for it.
    if (matchMedia("(pointer: fine)").matches) input.current?.focus({ preventScroll: true });
  }, []);
  const doubtful = letter.char && !letter.sure && !repeated;
  return (
    <div className="editor" role="group" aria-label="Selected letter">
      <LetterArt letter={letter} shapes={shapes} />
      {!letter.skipped && (
        <label className="is">
          <span>{repeated ? "Used twice. This is" : "This is"}</span>
          <input
            ref={input}
            value={letter.char}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            onFocus={(event) => event.target.select()}
            onChange={(event) => {
              const char = Array.from(event.target.value.replace(/\s/g, "")).at(-1);
              if (char) onRename(char);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && letter.char) onRename(letter.char);
            }}
          />
        </label>
      )}
      {doubtful && !letter.skipped && (
        <button className="primary" onClick={() => onRename(letter.char)}>
          Looks right
        </button>
      )}
      <div className="tools">
        {onJoin && <button onClick={onJoin}>Join with next</button>}
        {onSplit && <button onClick={onSplit}>Split</button>}
        <button onClick={onSkip}>{letter.skipped ? "Bring back" : "Leave out"}</button>
        <button onClick={onClose} aria-label="Close">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 3l10 10M13 3L3 13" />
          </svg>
        </button>
      </div>
    </div>
  );
}
