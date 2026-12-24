"use client";

import { useMotionTemplate, useMotionValueEvent, useScroll, useSpring, useTransform } from "motion/react";
import * as m from "motion/react-m";
import { useRef, useState, type CSSProperties } from "react";
import { ChoosePhoto } from "./choose-photo";
import { Letters, vars } from "./scroll";

export type FlyingLetter = { index: number; x: number; y: number; h: number; dx: number; dy: number; order: number };
type Hole = { x: number; y: number; rx: number; ry: number };
type Props = { width: number; height: number; count: number; scale: number; letters: FlyingLetter[]; hole: Hole };

const STEPS = [
  { title: "Photograph it.", text: "Marker, chalk, nib or print. One sheet, as many rows as you need." },
  { title: "Watch it trace.", text: "Every edge becomes a clean curve. Holes stay open. Letters share one baseline." },
  { title: "Type with it.", text: "The same letters, now in a font file you can install." },
];

/**
 * The hero and the explanation are one continuous shot. The frame opens to fill the screen, the sheet is
 * traced, its letters fly into words, then the view passes through the O into the next section.
 */
export function Journey({ width, height, count, scale, letters, hole }: Props) {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const p = useSpring(scrollYProgress, { stiffness: 170, damping: 32, restDelta: 0.0004 });
  const open = useTransform(p, [0, 0.15], [0, 1]);
  const draw = useTransform(p, [0.19, 0.42], [0, 1]);
  const lift = useTransform(p, [0.4, 0.5], [0, 1]);
  const fly = useTransform(p, [0.5, 0.72], [0, 1]);
  const through = useTransform(p, [0.79, 0.96], [0, 1]);
  const zoom = useTransform(through, (t) => Math.pow(90, t * t));
  const gone = useTransform(p, [0.95, 0.99], [1, 0]);
  // Hidden buttons leave the tab order; the headline stays readable to screen readers.
  const visibility = useTransform(open, (v) => (v < 1 ? "visible" : "hidden"));
  const first = useTransform(p, [0.13, 0.18, 0.27, 0.31], [0, 1, 1, 0]);
  const second = useTransform(p, [0.3, 0.35, 0.47, 0.51], [0, 1, 1, 0]);
  const third = useTransform(p, [0.51, 0.56, 0.77, 0.81], [0, 1, 1, 0]);
  const shown = [first, second, third];
  const transform = useMotionTemplate`scale(${zoom})`;
  // The outlines are invisible until the page moves, so the first load does without them.
  const [moved, setMoved] = useState(false);
  useMotionValueEvent(scrollYProgress, "change", (value) => {
    if (value > 0) setMoved(true);
  });
  const flying = new Map(letters.map((letter) => [letter.index, letter]));

  return (
    <section className="journey" id="top" ref={ref} aria-label="How it works">
      <m.div className="pin" style={{ ...vars({ "--open": open }), opacity: gone }}>
        <div className="stage coral">
          <div className="intro">
            <h1>
              <Letters>Turn a photo of</Letters> <br />
              <Letters>letters into a font.</Letters>
            </h1>
            <m.div className="intro-row" style={{ visibility }}>
              <p className="lead">
                Draw an alphabet, take a picture, get a font file you can install. Free, with no account.
              </p>
              <ChoosePhoto />
            </m.div>
          </div>
          <ol>
            {STEPS.map((step, index) => (
              <m.li key={step.title} style={vars({ "--on": shown[index] })}>
                <h2>{step.title}</h2>
                <p className="lead">{step.text}</p>
              </m.li>
            ))}
          </ol>
          <div className="sheet">
            <m.svg
              viewBox={`0 0 ${width} ${height}`}
              style={{
                ...vars({ "--draw": draw, "--lift": lift, "--fly": fly, "--through": through, "--k": scale }),
                transform,
                transformOrigin: `${(hole.x / width) * 100}% ${(hole.y / height) * 100}%`,
              }}
              role="img"
              aria-label="A photographed marker alphabet is traced, then its letters rearrange to spell “Make it yours”"
            >
              <image href="/sample-sheet.webp" width={width} height={height} />
              <ellipse className="hole" cx={hole.x} cy={hole.y} rx={hole.rx} ry={hole.ry} />
              {Array.from({ length: moved ? count : 0 }, (_, index) => {
                const letter = flying.get(index);
                const style = { "--i": index } as Record<string, string | number>;
                if (letter) {
                  style["--o"] = letter.order;
                  style["--dx"] = `${letter.dx}px`;
                  style["--dy"] = `${letter.dy}px`;
                  style.transformOrigin = `${letter.x}px ${letter.y + letter.h}px`;
                }
                return (
                  <use
                    key={index}
                    href={`#glyph-${index}`}
                    className={letter ? "goes" : "stays"}
                    style={style as CSSProperties}
                  />
                );
              })}
            </m.svg>
          </div>
        </div>
      </m.div>
    </section>
  );
}
