"use client";

import { useScroll, useSpring } from "motion/react";
import * as m from "motion/react-m";
import Image from "next/image";
import { useRef, type CSSProperties } from "react";
import { Head, vars } from "./scroll";

const RESULTS = [
  {
    tone: "tint",
    font: "Glyphly Nib",
    lines: ["Night", "market"],
    text: "From a broad nib. Thick and thin strokes survive the trace.",
    src: "/nib-sheet.webp",
    alt: "The sheet of navy broad-nib capitals this font was made from",
  },
  {
    tone: "coral",
    font: "Glyphly Chalk",
    lines: ["Iced tea", "& cake"],
    text: "From chalk on a board. Light letters on dark need no setup.",
    src: "/chalk-sheet.webp",
    alt: "The green board of slanted chalk capitals this font was made from",
  },
  {
    tone: "ink",
    font: "Glyphly Sample",
    lines: ["This way", "up!"],
    text: "From a fat marker. The sheet at the top of this page, wobbles and all.",
    src: "/sample-sheet.webp",
    alt: "The sheet of black marker capitals this font was made from",
  },
];

/** Real output: live text in fonts Glyphly made, beside the sheets they came from. Scrolling moves the row sideways. */
export function Results() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const p = useSpring(scrollYProgress, { stiffness: 170, damping: 32, restDelta: 0.0004 });
  return (
    <section className="results" ref={ref}>
      <div className="pin">
        <Head
          title="Real results."
          lead="Three sheets and the fonts they became. The big words are live text, not pictures."
        />
        <m.ul style={vars({ "--p": p })}>
          {RESULTS.map((result, index) => (
            <li key={result.font} className={`frame ${result.tone}`} style={{ "--n": index } as CSSProperties}>
              <p className="word" style={{ fontFamily: `"${result.font}", var(--body)` }}>
                {result.lines[0]}
                <br />
                {result.lines[1]}
              </p>
              <p className="lead">{result.text}</p>
              <Image
                src={result.src}
                alt={result.alt}
                width={1600}
                height={1480}
                sizes="(max-width: 800px) 60vw, 30vw"
              />
            </li>
          ))}
        </m.ul>
      </div>
    </section>
  );
}
