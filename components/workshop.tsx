"use client";

import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildFont, download, findLetters, listFonts, prepare, readLetters, removeFont, saveFont } from "@/lib/client";
import type { Letter, SavedFont, Sheet } from "@/lib/types";
import { Burst } from "./burst";
import { HoldButton } from "./hold-button";
import { LetterGrid, LetterSkeleton } from "./letter-grid";
import { SavedFonts } from "./saved-fonts";
import { Frame, Head } from "./scroll";
import { SelectionBar } from "./selection-bar";
import { Tester } from "./tester";

const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const LOWER = UPPER.toLowerCase();
const DIGITS = "0123456789";
/** Most sheets are a plain alphabet, so the count alone is a good first guess. */
const GUESSES: Record<number, string> = {
  10: DIGITS,
  26: UPPER,
  36: UPPER + DIGITS,
  52: UPPER + LOWER,
  62: UPPER + LOWER + DIGITS,
};

type Photo = { blob: Blob; url: string };
type Busy = "finding" | "reading" | "building" | null;

async function loadFace(font: SavedFont) {
  const face = new FontFace(`glyphly-${font.id}`, await font.font.arrayBuffer());
  document.fonts.add(await face.load());
}

function scrollTo(id: string) {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById(id)?.scrollIntoView({ behavior: still ? "auto" : "smooth" });
}

export function Workshop({ sampleCharacters }: { sampleCharacters: string }) {
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [letters, setLetters] = useState<Letter[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [typed, setTyped] = useState("");
  const [name, setName] = useState("My lettering");
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState("");
  const [shakes, setShakes] = useState(0);
  const [dropping, setDropping] = useState(false);
  const [bursts, setBursts] = useState(0);

  const [fonts, setFonts] = useState<SavedFont[]>([]);
  const [current, setCurrent] = useState<SavedFont | null>(null);
  const [spacing, setSpacing] = useState(0);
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
    setSelected(new Set());
    setTyped("");
    setError("");
    setBusy(null);
  }, []);

  const open = useCallback(
    async (file: Blob, characters?: string) => {
      reset();
      const mine = attempt.current;
      setBusy("finding");
      scrollTo("make");
      try {
        const blob = await prepare(file);
        if (mine !== attempt.current) return;
        url.current = URL.createObjectURL(blob);
        setPhoto({ blob, url: url.current });
        const found = await findLetters(blob);
        if (mine !== attempt.current) return;
        setSheet(found);
        setLetters(found.shapes.map((_, index) => ({ id: String(index), shapes: [index], skipped: false })));
        setTyped(characters ?? GUESSES[found.shapes.length] ?? "");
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
    const sample = async () => {
      try {
        const response = await fetch("/sample-sheet.webp");
        if (!response.ok) throw new Error();
        await open(await response.blob(), sampleCharacters);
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
      if (event.key === "Escape") setSelected(new Set());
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
  }, [open, sampleCharacters]);

  useEffect(() => {
    if (!removed) return;
    const timer = setTimeout(() => setRemoved(null), 6000);
    return () => clearTimeout(timer);
  }, [removed]);

  const kept = useMemo(() => letters.filter((letter) => !letter.skipped), [letters]);
  const characters = useMemo(() => Array.from(typed.replace(/\s/g, "")), [typed]);
  const names = useMemo(
    () => new Map(kept.flatMap((letter, index) => (characters[index] ? [[letter.id, characters[index]]] : []))),
    [kept, characters],
  );
  const repeated = characters.find((char, index) => characters.indexOf(char) !== index);
  const matches = kept.length > 0 && characters.length === kept.length && !repeated;

  let hint = `${characters.length} of ${kept.length} typed`;
  if (repeated) hint = `“${repeated}” is typed twice. Leave one out.`;
  else if (matches) hint = `All ${kept.length} letters matched`;
  else if (characters.length > kept.length)
    hint = `${characters.length - kept.length} too many. The photo has ${kept.length} letters.`;

  const picked = letters.filter((letter) => selected.has(letter.id));
  const positions = picked.map((letter) => letters.indexOf(letter));
  const canJoin =
    picked.length > 1 &&
    picked.length <= 6 &&
    positions.every((at, index) => !index || at === positions[index - 1] + 1);

  const toggle = (id: string) =>
    setSelected((before) => {
      const next = new Set(before);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const join = () => {
    setLetters((all) =>
      all.flatMap((letter) => {
        if (letter.id === picked[0].id)
          return [{ ...letter, id: `j${letter.id}`, shapes: picked.flatMap((p) => p.shapes), skipped: false }];
        return selected.has(letter.id) ? [] : [letter];
      }),
    );
    setSelected(new Set());
  };
  const split = () => {
    setLetters((all) =>
      all.flatMap((letter) =>
        selected.has(letter.id) && letter.shapes.length > 1
          ? letter.shapes.map((shape) => ({ id: String(shape), shapes: [shape], skipped: letter.skipped }))
          : [letter],
      ),
    );
    setSelected(new Set());
  };
  const skip = (skipped: boolean) => {
    // Drop or reopen the matching characters too, so the rest stay lined up.
    if (skipped) {
      const dropped = new Set(kept.flatMap((letter, index) => (selected.has(letter.id) ? [index] : [])));
      if (characters.length === kept.length) setTyped(characters.filter((_, index) => !dropped.has(index)).join(""));
    }
    setLetters((all) => all.map((letter) => (selected.has(letter.id) ? { ...letter, skipped } : letter)));
    setSelected(new Set());
  };

  const read = async () => {
    if (!photo) return;
    const mine = attempt.current;
    setBusy("reading");
    setError("");
    try {
      const result = await readLetters(photo.blob, letters.length);
      if (mine === attempt.current) {
        const all = Array.from(result);
        // The reader sees left-out letters as well, so drop those when the counts line up.
        setTyped(all.length === letters.length ? all.filter((_, index) => !letters[index].skipped).join("") : result);
      }
    } catch (problem) {
      if (mine === attempt.current) setError((problem as Error).message);
    }
    if (mine === attempt.current) setBusy(null);
  };

  const build = async () => {
    if (!photo) return;
    if (!matches) {
      setShakes((count) => count + 1);
      document.getElementById("characters")?.focus();
      return;
    }
    const mine = attempt.current;
    setBusy("building");
    setError("");
    setSelected(new Set());
    try {
      const items = kept.map((letter, index) => ({ char: characters[index], shapes: letter.shapes }));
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
      scrollTo("test");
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

  return (
    <>
      <section id="make" className="make">
        <Head
          title={sheet ? "Check it." : "Make yours."}
          lead={
            sheet
              ? "Make sure each letter has the right character under it, then build."
              : "Dark on light or light on dark, with a clear gap between letters. Draw each one once. Capitals fill in for lowercase."
          }
        />
        <input
          id="photo"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          tabIndex={-1}
          aria-label="Photo of letters"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) open(file);
          }}
        />
        <Frame tone="wash">
          <AnimatePresence mode="wait" initial={false}>
            {!photo && busy !== "finding" ? (
              <m.div
                key="empty"
                className="empty"
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.22 }}
              >
                <button
                  className="drop"
                  data-dropping={dropping || undefined}
                  onClick={() => document.getElementById("photo")?.click()}
                >
                  <span>{dropping ? "Let go to add it" : "Drop your photo here"}</span>
                  <small>or click to pick a PNG, JPG or WebP</small>
                </button>

                {error && (
                  <p className="problem" role="alert">
                    {error}
                  </p>
                )}
              </m.div>
            ) : (
              <m.div
                key="sheet"
                className="bench"
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.22 }}
              >
                <div className="photo" data-finding={busy === "finding" || undefined}>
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
                          data-skipped={letter.skipped || undefined}
                          data-selected={selected.has(letter.id) || undefined}
                          onClick={() => toggle(letter.id)}
                        />
                      ))}
                    </svg>
                  )}
                </div>
                <form
                  className="panel"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!busy) build();
                  }}
                >
                  <div role="status">
                    <h2>
                      {sheet
                        ? `Found ${letters.length} ${letters.length === 1 ? "letter" : "letters"}`
                        : "Finding letters…"}
                    </h2>
                  </div>
                  <m.div
                    key={shakes}
                    className="field"
                    animate={shakes ? { x: [0, -9, 8, -6, 4, 0] } : undefined}
                    transition={{ duration: 0.36 }}
                  >
                    <label htmlFor="characters">Type them in order, row by row</label>
                    <textarea
                      id="characters"
                      rows={3}
                      value={typed}
                      disabled={!sheet}
                      autoCapitalize="off"
                      autoComplete="off"
                      autoCorrect="off"
                      spellCheck={false}
                      aria-describedby="hint"
                      onChange={(event) => setTyped(event.target.value)}
                    />
                    <div className="meter" aria-hidden="true">
                      <i
                        data-state={matches ? "good" : repeated || characters.length > kept.length ? "bad" : undefined}
                        style={{ scale: `${kept.length ? Math.min(1, characters.length / kept.length) : 0} 1` }}
                      />
                    </div>
                    <p id="hint" data-bad={(sheet && shakes > 0 && !matches) || undefined}>
                      {sheet ? hint : "This takes a second or two."}
                    </p>
                  </m.div>
                  {sheet && (
                    <p className="reader">
                      <button type="button" className="link" onClick={read} disabled={busy !== null}>
                        {busy === "reading" ? "Reading…" : "Read them for me"}
                      </button>
                      <small>Sends the photo to OpenAI. Check the result.</small>
                    </p>
                  )}
                  <div className="field">
                    <label htmlFor="name">Font name</label>
                    <input id="name" value={name} maxLength={40} onChange={(event) => setName(event.target.value)} />
                  </div>
                  {error && (
                    <p className="problem" role="alert">
                      {error}
                    </p>
                  )}
                  <div className="actions">
                    <button
                      className="primary"
                      disabled={!sheet || busy !== null}
                      data-busy={busy === "building" || undefined}
                    >
                      {busy === "building" ? "Building your font…" : "Make my font"}
                    </button>
                    <HoldButton label="Hold to start over" onConfirm={reset} />
                  </div>
                  <small>Only use lettering you have the right to copy.</small>
                </form>
                <div className="tray">
                  {sheet ? (
                    <>
                      <p>Something wrong? Select letters to join pieces or leave them out.</p>
                      <LetterGrid
                        letters={letters}
                        shapes={sheet.shapes}
                        names={names}
                        selected={selected}
                        onToggle={toggle}
                      />
                    </>
                  ) : (
                    <LetterSkeleton />
                  )}
                </div>
              </m.div>
            )}
          </AnimatePresence>
        </Frame>
      </section>
      {sheet && (
        <SelectionBar
          picked={picked}
          shapes={sheet.shapes}
          canJoin={canJoin}
          onJoin={join}
          onSplit={split}
          onSkip={skip}
          onClear={() => setSelected(new Set())}
        />
      )}
      <section id="test" className="test">
        <Head title="Test it." lead="Type anything. Change the size and spacing until it feels right." />
        <Frame tone="tint">
          {bursts > 0 && sheet && (
            <Burst key={bursts} shapes={kept.flatMap((l) => l.shapes.map((i) => sheet.shapes[i]))} />
          )}
          <Tester
            family={current ? `glyphly-${current.id}` : "Glyphly Sample"}
            name={current?.name ?? null}
            spacing={spacing}
            onSpacing={setSpacing}
            onDownload={save}
          />
        </Frame>
      </section>
      <SavedFonts
        fonts={fonts}
        current={current?.id ?? null}
        removed={removed}
        onOpen={(font) => {
          setCurrent(font);
          setSpacing(font.spacing);
          scrollTo("test");
        }}
        onRemove={remove}
        onUndo={undo}
      />
    </>
  );
}
