"use client";

import { LazyMotion, MotionConfig, type MotionValue } from "motion/react";
import type { CSSProperties, ReactNode } from "react";

const loadFeatures = () => import("./motion-features").then((module) => module.default);

export function MotionRoot({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={loadFeatures} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}

/** Passes scroll progress to CSS, where the actual movement is described. */
export const vars = (values: Record<string, MotionValue<number> | number>) => values as unknown as CSSProperties;

export type HandFont = "marker" | "nib" | "chalk";

/** A word set in a font Glyphly made from a photo. One per heading, so the type itself shows what comes out. */
export function Hand({ font = "marker", children }: { font?: HandFont; children: ReactNode }) {
  return <span className={`hand ${font}`}>{children}</span>;
}

/** Splits a line so each letter can move by itself. Screen readers get the plain text. */
export function Letters({ children, from = 0 }: { children: string; from?: number }) {
  let n = from;
  return (
    <>
      <span className="sr">{children}</span>
      <span className="split" aria-hidden="true">
        {children.split(" ").map((word, index) => (
          <span key={index}>
            {Array.from(word).map((char) => (
              <i key={n} data-c={char} style={{ "--n": n++ } as CSSProperties}>
                {char}
              </i>
            ))}
          </span>
        ))}
      </span>
    </>
  );
}
