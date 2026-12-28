"use client";

import Lenis from "lenis";
import { useEffect, useRef } from "react";

/** The sections in order, and the ground each one lies on. Dark grounds take white text. */
const STOPS = [
  { id: "top", ground: "--ground-top", dark: true },
  { id: "make", ground: "--ground-make" },
  { id: "test", ground: "--ground-test" },
  { id: "fonts", ground: "--ground-fonts" },
  { id: "end", ground: "--ground-top", dark: true },
];

/** What drifts and fades around the sheet. scenes.css gives each its depth. */
const DRIFTS =
  ".make > header > *, .tester > header > *, .saved > header > *, .stage ol, .samples, .source, .dock, .rights, " +
  ".test-controls, .credit";

type Box = { x: number; y: number; height: number };
type Crossing = { start: number; end: number; pinned: boolean; from: HTMLElement; to: HTMLElement; a: Box; b: Box };

let lenis: Lenis | null = null;
let refresh = () => {};

/** Scrolls to a section with the same easing as the wheel. */
export function glideTo(id: string, immediate = false) {
  const target = document.getElementById(id)!;
  if (lenis) lenis.scrollTo(target, { immediate, force: true });
  else target.scrollIntoView();
  if (immediate) refresh();
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Where an element's middle is in the document, leaving out transforms. */
function boxOf(element: HTMLElement): Box {
  let x = element.offsetWidth / 2;
  let y = element.offsetHeight / 2;
  for (let node: HTMLElement | null = element; node; node = node.offsetParent as HTMLElement | null) {
    x += node.offsetLeft;
    // The opening shot is pinned. What counts is where it comes to rest: at the end of its section.
    y += node.matches(".pin") ? node.parentElement!.offsetHeight - node.offsetHeight : node.offsetTop;
  }
  return { x, y, height: element.offsetHeight };
}

/**
 * One sheet of paper goes through the whole page. Between two sections it leaves its place in the first, turns
 * over in 3D and lies down in the second. What looks like one object is the last card and the next one, back to
 * back: both follow the same path, and they trade places when the sheet is edge-on.
 *
 * Around it the ground changes shade and the text moves at its own depth. It all follows the scroll position, in
 * the same frame as the scrolling itself, and only touches transforms and opacity.
 */
export function TravellingPaper() {
  const ground = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const sections = STOPS.map((stop) => document.getElementById(stop.id)!);
    const nav = document.querySelector<HTMLElement>(".nav")!;
    let crossings: Crossing[] = [];
    let drifts: HTMLElement[][] = [];
    let stale = true;

    const measure = () => {
      const top = nav.offsetHeight;
      const table = sections[0].offsetParent as HTMLElement;
      crossings = sections.slice(1).map((next, index) => {
        const section = sections[index];
        const from = section.querySelector<HTMLElement>('[data-paper="out"], [data-paper=""]')!;
        const to = next.querySelector<HTMLElement>('[data-paper="in"], [data-paper=""]')!;
        return {
          start: table.offsetTop + section.offsetTop + section.offsetHeight - innerHeight,
          end: table.offsetTop + next.offsetTop - top,
          pinned: !!from.closest(".pin"),
          from,
          to,
          a: boxOf(from),
          b: boxOf(to),
        };
      });
      drifts = sections.map((section) => [...section.querySelectorAll<HTMLElement>(DRIFTS)]);
      stale = false;
    };

    const lay = (card: HTMLElement, own: Box, x: number, y: number, height: number, lift: number, angle: number) => {
      card.style.willChange = "transform";
      card.style.zIndex = "5";
      card.style.transform =
        `translate(${x - own.x}px, ${y - own.y}px) perspective(1700px) rotateX(${lift * 12}deg) ` +
        `rotateZ(${lift * -5}deg) rotateY(${angle}deg) scale(${(height / own.height) * (1 + lift * 0.05)})`;
    };
    const show = (card: HTMLElement, shown: boolean) => {
      card.style.opacity = shown ? "1" : "0";
      card.style.pointerEvents = shown ? "" : "none";
    };
    const rest = (card: HTMLElement) => {
      card.style.pointerEvents = "";
      card.style.transform = card.style.willChange = card.style.zIndex = card.style.opacity = "";
    };

    // Only what changed is written, so a section at rest costs nothing.
    const set = (elements: HTMLElement[], name: string, amount: number) => {
      const value = amount.toFixed(3);
      for (const element of elements) {
        if (element.style.getPropertyValue(name) !== value) element.style.setProperty(name, value);
      }
    };
    const tagline = [document.querySelector<HTMLElement>(".tagline")!];

    const update = () => {
      if (stale || crossings.some(({ from, to }) => !from.isConnected || !to.isConnected)) measure();
      const scroll = window.scrollY;
      let shade = 0;
      let before = 1;
      crossings.forEach(({ start, end, pinned, from, to, a, b }, index) => {
        const p = clamp((scroll - start) / Math.max(1, end - start));
        const text = smooth(clamp(p / 0.5));
        const arrived = smooth(clamp((p - 0.42) / 0.5));
        set(drifts[index], "--leave", text);
        set(drifts[index + 1], "--enter", arrived);
        if (index === crossings.length - 1) set(tagline, "--press", arrived);
        shade += smooth(clamp((p - 0.12) / 0.76));
        if (p === 0 || p === 1) {
          // A card in the middle belongs to two crossings; one that hasn't begun leaves it to the one before.
          if (p === 1) rest(to);
          else if (before === 1) rest(from);
          before = p;
          show(p === 0 ? to : from, false);
          return;
        }
        before = p;
        const t = smooth(p);
        const lift = Math.sin(Math.PI * p);
        // A pinned sheet was standing still on screen, so it sets off from there instead of jerking into motion.
        const linger = pinned ? (end - start) * p * (1 - p) ** 2 : 0;
        const [x, y, height] = [mix(a.x, b.x, t), mix(a.y, b.y, t) + linger, mix(a.height, b.height, t)];
        lay(from, a, x, y, height, lift, t * -180);
        lay(to, b, x, y, height, lift, 180 - t * 180);
        const turned = t >= 0.5;
        show(from, !turned);
        show(to, turned);
        sections[index].style.zIndex = turned ? "1" : "3";
        sections[index + 1].style.zIndex = turned ? "3" : "1";
      });
      const at = Math.min(Math.floor(shade), STOPS.length - 2);
      const part = shade - at;
      const color = `color-mix(in oklab, var(${STOPS[at].ground}), var(${STOPS[at + 1].ground}) ${(part * 100).toFixed(1)}%)`;
      ground.current!.style.background = nav.style.background = color;
      // White text gives way early on the way to a light ground, and comes back late.
      const dark = STOPS[at].dark ? part < 0.35 : STOPS[at + 1].dark ? part > 0.65 : false;
      nav.toggleAttribute("data-light", !dark);
    };

    refresh = () => {
      stale = true;
      update();
    };
    lenis = new Lenis({ autoRaf: true, lerp: 0.1, anchors: true });
    // Called in the frame that scrolls. The browser's own event comes a frame later, which would show as jitter.
    lenis.on("scroll", update);
    addEventListener("scroll", update, { passive: true });
    addEventListener("resize", refresh);
    const resized = new ResizeObserver(refresh);
    // A photo swaps the cards and text of a section for others.
    const changed = new MutationObserver(refresh);
    for (const section of sections) {
      resized.observe(section);
      changed.observe(section, { childList: true, subtree: true });
    }
    // Tabbing to something that is still arriving, or already leaving, goes to where it can be seen.
    const reach = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      requestAnimationFrame(() => {
        const target = document.activeElement as HTMLElement;
        const index = sections.findIndex((section) => section.contains(target));
        if (index < 1) return;
        const { end } = crossings[index - 1];
        const leaves = crossings[index]?.start ?? Infinity;
        if (window.scrollY >= end && window.scrollY <= leaves) return;
        lenis?.scrollTo(window.scrollY < end ? end : leaves, { immediate: true, force: true });
        refresh();
        target.scrollIntoView({ block: "nearest" });
      });
    };
    document.addEventListener("keydown", reach);
    document.querySelector(".table")!.toggleAttribute("data-live", true);
    refresh();
    return () => {
      lenis?.destroy();
      lenis = null;
      refresh = () => {};
      removeEventListener("scroll", update);
      removeEventListener("resize", refresh);
      resized.disconnect();
      changed.disconnect();
      document.removeEventListener("keydown", reach);
    };
  }, []);

  return <div className="ground" ref={ground} aria-hidden="true" />;
}
