"use client";

import { useScroll } from "motion/react";
import * as m from "motion/react-m";
import { useRef } from "react";
import { maker } from "@/lib/site";
import { Frame, Letters, vars } from "./scroll";

/** Two lines: the tagline, then who made it and where to find them. */
export function Footer() {
  const ref = useRef<HTMLParagraphElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end 0.72"] });
  return (
    <footer>
      <Frame tone="coral" last>
        <m.p ref={ref} className="tagline" style={vars({ "--p": scrollYProgress })}>
          <Letters>Draw it once.</Letters> <Letters>Type it forever.</Letters>
        </m.p>
        <div className="credit">
          <p className="lead">Made by {maker.name}</p>
          <ul>
            {maker.links.map((link) => (
              <li key={link.label}>
                <a href={link.url} target="_blank" rel="noopener noreferrer">
                  <svg viewBox={`0 0 ${link.box} ${link.box}`} aria-hidden="true">
                    <path d={link.icon} />
                  </svg>
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </Frame>
    </footer>
  );
}
