"use client";

import { useMotionValueEvent, useScroll } from "motion/react";
import * as m from "motion/react-m";
import Image from "next/image";
import { useState } from "react";
import { ThemeToggle } from "./theme-toggle";

const LINKS = [
  { id: "make", label: "Make" },
  { id: "test", label: "Test" },
  { id: "fonts", label: "Your fonts" },
];

export function Nav() {
  const [here, setHere] = useState("");
  const { scrollY, scrollYProgress } = useScroll();
  useMotionValueEvent(scrollY, "change", () => {
    // The last section to pass the middle of the screen is the current one.
    const middle = innerHeight / 2;
    const passed = LINKS.findLast((link) => document.getElementById(link.id)!.getBoundingClientRect().top < middle);
    setHere(passed?.id ?? "");
  });
  return (
    <header className="nav">
      <a className="logo" href="#top" aria-label="Glyphly, back to top">
        <Image src="/glyphly-mark-clean.svg" alt="" width={36} height={36} unoptimized />
        <span>Glyphly</span>
      </a>
      <nav aria-label="Main">
        {LINKS.map((link) => (
          <a key={link.id} href={`#${link.id}`} aria-current={here === link.id || undefined}>
            {here === link.id && (
              <m.i layoutId="here" transition={{ type: "spring", stiffness: 420, damping: 34 }} aria-hidden="true" />
            )}
            <span>{link.label}</span>
          </a>
        ))}
      </nav>
      <ThemeToggle />
      <m.div className="progress" style={{ scaleX: scrollYProgress }} aria-hidden="true" />
    </header>
  );
}
