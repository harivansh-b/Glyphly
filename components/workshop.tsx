"use client";

import * as m from "motion/react-m";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { buildFont, download, findLetters, listFonts, prepare, removeFont, saveFont } from "@/lib/client";
import type { Letter, SavedFont, Sheet } from "@/lib/types";
import { Burst } from "./burst";
import { trySample } from "./choose-photo";
import { LetterEditor } from "./letter-editor";
import { HoldButton } from "./hold-button";
import { LetterGrid, LetterSkeleton } from "./letter-grid";
import { SavedFonts } from "./saved-fonts";
import { glideTo } from "./paper";
import { Hand } from "./scroll";
import { Tester } from "./tester";

const STEPS = ["Photo", "Check", "Font"];
const SAMPLES = [
  { name: "sample", label: "Marker", family: "Glyphly Sample" },
  { name: "nib", label: "Broad nib", family: "Glyphly Nib" },
  { name: "chalk", label: "Chalk", family: "Glyphly Chalk" },
];

type Photo = { blob: Blob; url: string };
type Busy = "finding" | "building" | null;

async function loadFace(font: SavedFont) {
  const face = new FontFace(`glyphly-${font.id}`, await font.font.arrayBuffer());
  document.fonts.add(await face.load());
}

const isStill = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The picture that was clicked travels into the workshop, so it is clearly the same sheet. */
function carrySheet(from: HTMLElement | null, update: () => void) {
  if (!from || !document.startViewTransition || isStill()) return update();
  const root = document.documentElement;
  from.style.viewTransitionName = "sheet";
  root.dataset.travel = "";
  const trip = document.startViewTransition(() => {
    from.style.viewTransitionName = "";
    update();
  });
  trip.ready.catch(() => {}); // skipped when the tab is hidden; the update still happens
  trip.finished.catch(() => {}).finally(() => delete root.dataset.travel);
}

export function Workshop() {
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [letters, setLetters] = useState<Letter[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [typing, setTyping] = useState<string | null>(null); // the whole line, while it is being typed
  const [name, setName] = useState("My lettering");
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState("");
  const [shakes, setShakes] = useState(0);
  const [dropping, setDropping] = useState(false);
  const [bursts, setBursts] = useState(0);
  const [made, setMade] = useState(false);

  const [fonts, setFonts] = useState<SavedFont[]>([]);
  const [current, setCurrent] = useState<SavedFont | null>(null);
  const [spacing, setSpacing] = useState(0);
  const [sample, setSample] = useState(SAMPLES[0]); // what the test sheet shows until there is a font
  const [removed, setRemoved] = useState<SavedFont | null>(null);

  const attempt = useRef(0); // ignores replies for a photo that has since been replaced
  const url = useRef<string>(undefined);

  const reset = useCallback(() => {
    attempt.current++;
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = undefined;
    setPhoto(null);
    setSheet(null);
    setLetters([]);
    setSelected(null);
    setTyping(null);
    setMade(false);
    setError("");
    setBusy(null);
  }, []);

  const open = useCallback(
    async (file: Blob, from?: HTMLElement | null) => {
      reset();
      const mine = attempt.current;
      setBusy("finding");
      if (from === undefined) glideTo("make");
      try {
        const blob = await prepare(file);
        if (mine !== attempt.current) return;
        const shown = { blob, url: URL.createObjectURL(blob) };
        url.current = shown.url;
        if (from !== undefined)
          carrySheet(from, () => {
            flushSync(() => setPhoto(shown));
            glideTo("make", true);
          });
        else setPhoto(shown);
        const found = await findLetters(blob);
        if (mine !== attempt.current) return;
        setSheet(found);
        setLetters(
          found.shapes.map(({ char, sure }, index) => ({
            id: String(index),
            shapes: [index],
            char,
            sure,
            skipped: false,
          })),
        );
        setBusy(null);
      } catch (problem) {
        if (mine !== attempt.current) return;
        reset();
        setError((problem as Error).message);
      }
    },
    [reset],
  );

  useEffect(() => {
    listFonts()
      .then(async (saved) => {
        await Promise.allSettled(saved.map(loadFace));
        setFonts(saved);
      })
      .catch(() => {}); // private windows can block storage; the tool still works without it
  }, []);

  useEffect(() => {
    const sample = async (event: Event) => {
      const { src, from } = (event as CustomEvent<{ src: string; from: HTMLElement | null }>).detail;
      try {
        const response = await fetch(src);
        if (!response.ok) throw new Error();
        await open(await response.blob(), from);
      } catch {
        setError("The sample sheet didn’t load. Try again.");
      }
    };
    const over = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
      setDropping(true);
    };
    const leave = (event: DragEvent) => {
      if (!event.relatedTarget) setDropping(false);
    };
    const drop = (event: DragEvent) => {
      setDropping(false);
      const file = event.dataTransfer?.files[0];
      if (!file) return;
      event.preventDefault();
      open(file);
    };
    const paste = (event: ClipboardEvent) => {
      const file = event.clipboardData?.files[0];
      if (file?.type.startsWith("image/")) open(file);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelected(null);
    };
    window.addEventListener("glyphly:sample", sample);
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    window.addEventListener("paste", paste);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("glyphly:sample", sample);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
      window.removeEventListener("paste", paste);
      window.removeEventListener("keydown", escape);
    };
  }, [open]);

  useEffect(() => {
    if (!removed) return;
    const timer = setTimeout(() => setRemoved(null), 6000);
    return () => clearTimeout(timer);
  }, [removed]);

  const kept = useMemo(() => letters.filter((letter) => !letter.skipped), [letters]);
  const counts = new Map<string, number>();
  for (const { char } of kept) if (char) counts.set(char, (counts.get(char) ?? 0) + 1);
  const repeated = kept.filter((letter) => (counts.get(letter.char) ?? 0) > 1);
  const unnamed = kept.filter((letter) => !letter.char);
  const guesses = kept.filter((letter) => letter.char && !letter.sure);
  const blocked = [...unnamed, ...repeated];
  const toCheck = [...new Set([...blocked, ...guesses])];
  const ready = kept.length > 0 && !blocked.length;

  let status = `All ${kept.length} letters named`;
  if (unnamed.length) status = `${unnamed.length} still ${unnamed.length === 1 ? "needs" : "need"} a character`;
  else if (repeated.length) status = `“${repeated[0].char}” is used twice`;
  else if (guesses.length) status = `${guesses.length} worth a second look`;

  const picked = letters.find((letter) => letter.id === selected);
  const rowOf = (letter: Letter) => sheet?.shapes[letter.shapes[0]].row;
  const following = picked && letters[letters.indexOf(picked) + 1];
  const canJoin = !!picked && !!following && rowOf(picked) === rowOf(following);

  /** Select a letter, or go back to the one just left so the keyboard keeps its place. */
  const select = (id: string | null) => {
    const back = selected;
    setSelected(id);
    requestAnimationFrame(() => {
      const tile = document.getElementById(`letter-${id ?? back}`);
      if (id) tile?.scrollIntoView({ block: "nearest", behavior: isStill() ? "auto" : "smooth" });
      else tile?.focus({ preventScroll: true });
    });
  };
  const next = (after: string) => select(toCheck.find((letter) => letter.id !== after)?.id ?? null);

  /** If another letter already has this character the two trade places, so mixing up O and 0 is one fix. */
  const rename = (letter: Letter, char: string) => {
    const other = kept.find((l) => l.id !== letter.id && l.char === char);
    setLetters((all) =>
      all.map((l) => {
        if (l.id === letter.id) return { ...l, char, sure: true };
        return l.id === other?.id ? { ...l, char: letter.char, sure: false } : l;
      }),
    );
    // The one it traded with changed too, so that's the next to look at.
    if (other) select(other.id);
    else next(letter.id);
  };
  const typeAll = (text: string) => {
    const characters = Array.from(text.replace(/\s/g, ""));
    setTyping(text);
    setLetters((all) => {
      let at = 0;
      return all.map((l) => (l.skipped ? l : { ...l, char: characters[at++] ?? "", sure: true }));
    });
  };
  const extra = typing === null ? 0 : Array.from(typing.replace(/\s/g, "")).length - kept.length;

  const join = () => {
    if (!picked || !following) return;
    const id = `${picked.id}+${following.id}`;
    const whole = { ...picked, id, shapes: [...picked.shapes, ...following.shapes], sure: false, skipped: false };
    setLetters((all) => all.flatMap((l) => (l.id === picked.id ? [whole] : l.id === following.id ? [] : [l])));
    setSelected(id);
  };
  const split = () => {
    if (!picked || !sheet) return;
    const taken = new Set(letters.filter((l) => l.id !== picked.id).map((l) => l.char));
    const parts = picked.shapes.map((shape) => {
      const { char } = sheet.shapes[shape];
      const free = !taken.has(char);
      taken.add(char);
      return { id: String(shape), shapes: [shape], char: free ? char : "", sure: false, skipped: picked.skipped };
    });
    setLetters((all) => all.flatMap((l) => (l.id === picked.id ? parts : [l])));
    setSelected(parts[0].id);
  };
  const skip = () => {
    if (!picked) return;
    const skipped = !picked.skipped;
    const clash = !skipped && kept.some((l) => l.char === picked.char);
    setLetters((all) => all.map((l) => (l.id === picked.id ? { ...l, skipped, char: clash ? "" : l.char } : l)));
    if (skipped) select(null);
  };

  const build = async () => {
    if (!photo) return;
    if (!ready) {
      setShakes((count) => count + 1);
      if (blocked.length) select(blocked[0].id);
      return;
    }
    const mine = attempt.current;
    setBusy("building");
    setError("");
    try {
      const items = kept.map((letter) => ({ char: letter.char, shapes: letter.shapes }));
      const title = name.trim() || "My lettering";
      const blob = await buildFont(photo.blob, items, title, 0);
      const font: SavedFont = {
        id: crypto.randomUUID(),
        name: title,
        created: Date.now(),
        spacing: 0,
        font: blob,
        photo: photo.blob,
        items,
      };
      await loadFace(font);
      await saveFont(font).catch(() => {});
      setFonts((all) => [font, ...all]);
      if (mine !== attempt.current) return;
      setCurrent(font);
      setSpacing(0);
      setBursts((count) => count + 1);
      setMade(true);
      glideTo("test");
    } catch (problem) {
      if (mine === attempt.current) setError((problem as Error).message);
    }
    if (mine === attempt.current) setBusy(null);
  };

  const save = async () => {
    if (!current) return;
    if (spacing === current.spacing) return download(current.font, current.name);
    const blob = await buildFont(current.photo, current.items, current.name, spacing);
    download(blob, current.name);
  };

  const remove = (font: SavedFont) => {
    setFonts((all) => all.filter((other) => other.id !== font.id));
    setRemoved(font);
    if (current?.id === font.id) setCurrent(null);
    removeFont(font.id).catch(() => {});
  };
  const undo = () => {
    if (!removed) return;
    saveFont(removed).catch(() => {});
    setFonts((all) => [...all, removed].sort((a, b) => b.created - a.created));
    setRemoved(null);
  };

  const working = photo !== null || busy === "finding";
  const step = made ? 2 : sheet ? 1 : 0;
  /** Pointing at a letter lights up its twin, on the photo or in the tiles. */
  const point = (event: React.PointerEvent<HTMLDivElement>) => {
    const id = (event.target as Element).closest<HTMLElement>("[data-letter]")?.dataset.letter;
    for (const node of event.currentTarget.querySelectorAll<HTMLElement>("[data-letter]"))
      node.toggleAttribute("data-pointed", event.type !== "pointerleave" && node.dataset.letter === id);
  };

  return (
    <>
      <section className="layer" id="make">
        <div className="make" data-empty={!working || undefined}>
          <header>
            <h2>
              {sheet ? (
                <>
                  <Hand>Did</Hand> we get it right?
                </>
              ) : (
                <>
                  <Hand>Your</Hand> turn.
                </>
              )}
            </h2>
            <p className="lead">
              {sheet
                ? "We’ve read every letter for you. If one is wrong, click it and type what it should be."
                : "Write the alphabet, photograph it, and add the photo here. You only do it once."}
            </p>
            {!working && (
              <ul className="tips">
                <li>Dark pen on plain paper</li>
                <li>A gap around every letter</li>
                <li>Each letter once. Capitals fill in for lowercase</li>
              </ul>
            )}
            <ol className="steps" aria-label="Progress">
              {STEPS.map((label, index) => (
                <li
                  key={label}
                  data-done={index < step || made || undefined}
                  aria-current={index === step ? "step" : undefined}
                >
                  {label}
                </li>
              ))}
            </ol>
          </header>
        <input
          id="photo"
          type="file"
          accept="image/*"
          tabIndex={-1}
          aria-label="Photo of letters"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) open(file);
          }}
        />
          {!working ? (
            <div className="empty">
              <button
                className="drop"
                data-paper=""
                data-dropping={dropping || undefined}
                onClick={() => document.getElementById("photo")?.click()}
              >
                <svg viewBox="0 0 48 48" aria-hidden="true">
                  <path d="M24 33V9M14 18.5 24 8.5l10 10M8 31v8.5h32V31" />
                </svg>
                <span>{dropping ? "Let go to add it" : "Drop your photo here"}</span>
                <b>Choose a photo</b>
                <small>Photos aren’t kept on our server.</small>
              </button>
              <div className="samples">
                <p>Nothing written yet? Try one of ours.</p>
                <ul>
                  {SAMPLES.map(({ name, label }) => (
                    <li key={name}>
                      <button onClick={(event) => trySample(name, event.currentTarget.querySelector("img"))}>
                        <Image src={`/${name}-sheet.webp`} alt="" width={240} height={222} sizes="160px" />
                        {label}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              {error && (
                <p className="problem" role="alert">
                  {error}
                </p>
              )}
            </div>
          ) : (
            <div className="bench" onPointerOver={point} onPointerLeave={point}>
              <div className="source">
                <div className="photo" data-paper="in" data-finding={busy === "finding" || undefined}>
                  {photo && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={photo.url} alt="Your photo" />
                  )}
                  {sheet && (
                    <svg viewBox={`0 0 ${sheet.width} ${sheet.height}`} preserveAspectRatio="none" aria-hidden="true">
                      {letters.map((letter) => (
                        <path
                          key={letter.id}
                          d={letter.shapes.map((index) => sheet.shapes[index].path).join("")}
                          data-letter={letter.id}
                          data-skipped={letter.skipped || undefined}
                          data-selected={selected === letter.id || undefined}
                          onClick={() => select(letter.id)}
                        />
                      ))}
                    </svg>
                  )}
                </div>
                <HoldButton label="Hold to start over" onConfirm={reset} />
              </div>
              <div className="tray" data-paper="out">
                <div role="status">
                  <h3>
                    {sheet
                      ? `${letters.length} ${letters.length === 1 ? "letter" : "letters"} found`
                      : "Finding your letters…"}
                  </h3>
                </div>
                {sheet ? (
                  <>
                    <LetterGrid letters={letters} shapes={sheet.shapes} selected={selected} onSelect={select} />
                    <details className="field">
                      <summary>Type them all at once</summary>
                      <label htmlFor="characters">In order, row by row</label>
                      <textarea
                        id="characters"
                        rows={2}
                        value={typing ?? kept.map((letter) => letter.char).join("")}
                        autoCapitalize="off"
                        autoComplete="off"
                        autoCorrect="off"
                        spellCheck={false}
                        aria-describedby="hint"
                        onChange={(event) => typeAll(event.target.value)}
                        onBlur={() => setTyping(null)}
                      />
                      <p id="hint" data-bad={extra > 0 || undefined}>
                        {extra > 0
                          ? `${extra} too many. The photo has ${kept.length} letters.`
                          : `${kept.length - unnamed.length} of ${kept.length} named`}
                      </p>
                    </details>
                  </>
                ) : (
                  <LetterSkeleton />
                )}
              </div>
              {sheet && (
                <m.div
                  key={shakes}
                  className="dock"
                  animate={shakes ? { x: [0, -9, 8, -6, 4, 0] } : undefined}
                  transition={{ duration: 0.36 }}
                >
                  {picked ? (
                    <LetterEditor
                      key={picked.id}
                      letter={picked}
                      shapes={sheet.shapes}
                      repeated={repeated.includes(picked)}
                      onRename={(char) => rename(picked, char)}
                      onJoin={canJoin ? join : undefined}
                      onSplit={picked.shapes.length > 1 ? split : undefined}
                      onSkip={skip}
                      onClose={() => select(null)}
                    />
                  ) : (
                    <form
                      className="finish"
                      onSubmit={(event) => {
                        event.preventDefault();
                        if (!busy) build();
                      }}
                    >
                      <div className="status">
                        <p role="status">{status}</p>
                        <div className="meter" aria-hidden="true">
                          <i style={{ scale: `${kept.length ? 1 - toCheck.length / kept.length : 0} 1` }} />
                        </div>
                      </div>
                      {toCheck.length > 0 && (
                        <button type="button" className="soft" onClick={() => select(toCheck[0].id)}>
                          Check {toCheck.length === 1 ? "it" : "them"}
                        </button>
                      )}
                      <label className="name">
                        <span>Font name</span>
                        <input value={name} maxLength={40} onChange={(event) => setName(event.target.value)} />
                      </label>
                      <button className="primary" disabled={busy !== null} data-busy={busy === "building" || undefined}>
                        {busy === "building" ? "Building your font…" : "Make my font"}
                      </button>
                    </form>
                  )}
                  {error && (
                    <p className="problem" role="alert">
                      {error}
                    </p>
                  )}
                </m.div>
              )}
              <small className="rights">Only use lettering you have the right to copy.</small>
            </div>
          )}
        </div>
      </section>
      <section className="layer" id="test">
          {bursts > 0 && sheet && (
            <Burst key={bursts} shapes={kept.flatMap((l) => l.shapes.map((i) => sheet.shapes[i]))} />
          )}
          <Tester
            family={current ? `glyphly-${current.id}` : sample.family}
            name={current?.name ?? null}
            sample={sample.label}
            spacing={spacing}
            onSpacing={setSpacing}
            onDownload={save}
          />
      </section>
      <SavedFonts
        fonts={fonts}
        samples={SAMPLES}
        onSample={(label) => {
          setCurrent(null);
          setSample(SAMPLES.find((other) => other.label === label)!);
          glideTo("test");
        }}
        current={current?.id ?? null}
        removed={removed}
        onOpen={(font) => {
          setCurrent(font);
          setSpacing(font.spacing);
          glideTo("test");
        }}
        onRemove={remove}
        onUndo={undo}
      />
    </>
  );
}
