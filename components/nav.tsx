"use client";

import { useScroll } from "motion/react";
import * as m from "motion/react-m";
import Image from "next/image";
import { useEffect, useState } from "react";
import { ThemeToggle } from "./theme-toggle";

const LINKS = [
  { id: "make", label: "Make" },
  { id: "test", label: "Test" },
  { id: "fonts", label: "Your fonts" },
];

export function Nav() {
  const [here, setHere] = useState("");
  const { scrollYProgress } = useScroll();
  useEffect(() => {
    // Whichever section crosses the middle of the screen is the current one.
    const seen = new Set<string>();
    const watch = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) seen.add(entry.target.id);
          else seen.delete(entry.target.id);
        }
        setHere(LINKS.findLast((link) => seen.has(link.id))?.id ?? "");
      },
      { rootMargin: "-50% 0px -50% 0px" },
    );
    for (const link of LINKS) {
      const section = document.getElementById(link.id);
      if (section) watch.observe(section);
    }
    return () => watch.disconnect();
  }, []);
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
