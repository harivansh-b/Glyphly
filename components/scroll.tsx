"use client";

import { LazyMotion, MotionConfig, useReducedMotion, useScroll, useTransform, type MotionValue } from "motion/react";
import * as m from "motion/react-m";
import { useRef, type CSSProperties, type ReactNode } from "react";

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

/** The heading every section shares: headline on the left, one lead line on the right. */
export function Head({ title, lead }: { title: string; lead: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "start 0.45"] });
  return (
    <m.div ref={ref} className="head" style={vars({ "--p": scrollYProgress })}>
      <h2>
        <Letters key={title}>{title}</Letters>
      </h2>
      <p className="lead">{lead}</p>
    </m.div>
  );
}

/** The frame every section's content lives in. It opens from the middle as it arrives. */
export function Frame({
  tone,
  last,
  children,
}: {
  tone: "wash" | "tint" | "coral";
  last?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", last ? "end end" : "start 0.35"] });
  const clipPath = useTransform(scrollYProgress, (p) => {
    const shut = still ? 0 : 1 - p;
    return `inset(${shut * 90}px ${shut * 32}% 0px round ${32 + shut * 60}px)`;
  });
  const y = useTransform(scrollYProgress, [0, 1], [still ? 0 : 110, 0]);
  return (
    <div ref={ref}>
      <m.div className={`frame ${tone}`} style={{ clipPath }}>
        <m.div style={{ y }}>{children}</m.div>
      </m.div>
    </div>
  );
}
