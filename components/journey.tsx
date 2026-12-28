"use client";

import { useMotionValueEvent, useScroll, useTransform } from "motion/react";
import * as m from "motion/react-m";
import { useRef, useState, type CSSProperties } from "react";
import { ChoosePhoto } from "./choose-photo";
import { Hand, Letters, vars } from "./scroll";

export type FlyingLetter = { index: number; x: number; y: number; h: number; dx: number; dy: number; order: number };
type Props = { width: number; height: number; count: number; scale: number; letters: FlyingLetter[] };

const STEPS = [
  { title: "Write the alphabet.", text: "Any pen, any plain paper. Capitals and numbers are plenty to start with." },
  { title: "We trace every letter.", text: "Wobbles and all, so it still looks like you." },
  { title: "Type like yourself.", text: "The same letters, now on your keyboard." },
];

/**
 * The hero and the explanation are one continuous shot. The photo stands up from the desk, is
 * traced, and its letters rearrange into words. Then the same sheet travels on into the next section (see paper.tsx).
 */
export function Journey({ width, height, count, scale, letters }: Props) {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const open = useTransform(scrollYProgress, [0, 0.18], [0, 1]);
  const draw = useTransform(scrollYProgress, [0.22, 0.5], [0, 1]);
  const lift = useTransform(scrollYProgress, [0.48, 0.6], [0, 1]);
  const fly = useTransform(scrollYProgress, [0.6, 0.88], [0, 1]);
  // The sheet stands at an angle while it is traced and squares up as its letters lift off.
  const turn = useTransform(scrollYProgress, [0.1, 0.22, 0.5, 0.64], [0, 1, 1, 0]);
  // Hidden buttons leave the tab order; the headline stays readable to screen readers.
  const visibility = useTransform(open, (v) => (v < 1 ? "visible" : "hidden"));
  const first = useTransform(scrollYProgress, [0.15, 0.22, 0.33, 0.39], [0, 1, 1, 0]);
  const second = useTransform(scrollYProgress, [0.37, 0.43, 0.56, 0.62], [0, 1, 1, 0]);
  const third = useTransform(scrollYProgress, [0.6, 0.68], [0, 1]);
  const shown = [first, second, third];
  // The outlines are invisible until the page moves, so the first load does without them.
  const [moved, setMoved] = useState(false);
  useMotionValueEvent(scrollYProgress, "change", (value) => {
    if (value > 0) setMoved(true);
  });
  const flying = new Map(letters.map((letter) => [letter.index, letter]));

  const traced = Array.from({ length: moved ? count : 0 }, (_, index) => index);
  return (
    <section className="journey" id="top" ref={ref} aria-label="How it works">
      <div className="pin">
        <div className="stage">
          <m.div className="intro" style={vars({ "--open": open })}>
            <h1>
              <Hand>Your handwriting,</Hand> <br />
              <Letters>as a font.</Letters>
            </h1>
            <m.div className="intro-row" style={{ visibility }}>
              <p className="lead">
                Write the alphabet on paper, take a photo, and type in your own hand in any app. Free, with no account.
              </p>
              <ChoosePhoto />
            </m.div>
          </m.div>
          <ol>
            {STEPS.map((step, index) => (
              <m.li key={step.title} style={vars({ "--on": shown[index] })}>
                <h2>{step.title}</h2>
                <p className="lead">{step.text}</p>
              </m.li>
            ))}
          </ol>
          <m.div className="sheet" style={vars({ "--open": open, "--turn": turn })}>
            <div data-paper="">
              {/* In layers, so the photo isn't painted again for every step of a line */}
              <m.img
                src="/sample-sheet.webp"
                width={width}
                height={height}
                alt="A photographed marker alphabet is traced, then its letters rearrange to spell “Make it yours”"
                style={vars({ "--lift": lift })}
              />
              <m.svg
                className="outlines"
                viewBox={`0 0 ${width} ${height}`}
                style={vars({ "--draw": draw, "--lift": lift })}
                aria-hidden="true"
              >
                {traced.map((index) => (
                  <use key={index} href={`#glyph-${index}`} style={{ "--i": index } as CSSProperties} />
                ))}
              </m.svg>
              <m.svg
                className="letterforms"
                viewBox={`0 0 ${width} ${height}`}
                style={vars({ "--lift": lift, "--fly": fly, "--k": scale })}
                aria-hidden="true"
              >
                {traced.map((index) => {
                  const letter = flying.get(index);
                  const style = letter && {
                    "--o": letter.order,
                    "--dx": `${letter.dx}px`,
                    "--dy": `${letter.dy}px`,
                    transformOrigin: `${letter.x}px ${letter.y + letter.h}px`,
                  };
                  return (
                    <use
                      key={index}
                      href={`#glyph-${index}`}
                      className={letter ? "goes" : "stays"}
                      style={style as CSSProperties | undefined}
                    />
                  );
                })}
              </m.svg>
            </div>
          </m.div>
        </div>
      </div>
    </section>
  );
}
