"use client";

import { useState } from "react";
import styles from "./tool-shell.module.css";

const blue = "#5667ff";

export default function ToolShell() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [characters, setCharacters] = useState("ABCDEFGHIJKLMNOPQRSTUVWXYZ");
  const [text, setText] = useState("Glyphly");
  const [status, setStatus] = useState("Add a reference to begin.");
  const [busy, setBusy] = useState(false);
  const [fontReady, setFontReady] = useState(false);
  const chooseFile = (selected: File | undefined) => {
    if (!selected) return;
    setFile(selected);
    setPreview(URL.createObjectURL(selected));
    setStatus("Reference added. Ready to analyze.");
    setFontReady(false);
  };
  const analyze = async () => {
    if (!file) return setStatus("Add a reference image first.");
    setBusy(true);
    setStatus("Reading the letterforms…");
    try {
      const data = await file.arrayBuffer();
      const base64 = `data:${file.type};base64,${btoa(String.fromCharCode(...Array.from(new Uint8Array(data))))}`;
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: base64 }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      if (result.suggestedText) setText(result.suggestedText);
      setStatus(
        `Style mapped — ${result.summary || "your controls are ready."}`,
      );
    } catch (error) {
      setStatus(
        error instanceof Error ? error.message : "Analysis unavailable.",
      );
    } finally {
      setBusy(false);
    }
  };
  const build = async () => {
    if (!file) return setStatus("Add a glyph sheet first.");
    setBusy(true);
    setStatus("Tracing glyphs and building your font…");
    try {
      const form = new FormData();
      form.append("image", file);
      form.append("characters", characters);
      const response = await fetch("/api/font", { method: "POST", body: form });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error);
      }
      const blob = await response.blob();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "glyphly-recreation.ttf";
      link.click();
      setFontReady(true);
      setStatus("Your font is ready to install.");
    } catch (error) {
      setStatus(
        error instanceof Error ? error.message : "Font generation failed.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className={styles.shell}>
      <header className={styles.nav}>
        <a className={styles.logo} href="#top">
          <span className={styles.logoMark}>G</span>
          <span>glyphly</span>
        </a>
        <nav>
          <a href="#workspace">Workspace</a>
          <a href="#process">Process</a>
          <a href="#font">Font builder</a>
        </nav>
        <button
          className={styles.navCta}
          onClick={() =>
            document
              .getElementById("workspace")
              ?.scrollIntoView({ behavior: "smooth" })
          }
        >
          Start building <span>↗</span>
        </button>
      </header>
      <section className={styles.hero} id="top">
        <div className={styles.heroTag}>
          <i /> REFERENCE-TO-FONT TOOL
        </div>
        <h1>
          Make a typeface
          <br />
          <em>from anything.</em>
        </h1>
        <p>
          Bring in a piece of lettering you love. Glyphly turns its shapes into
          a font you can use, tune, and keep.
        </p>
        <button
          className={styles.heroLink}
          onClick={() =>
            document
              .getElementById("workspace")
              ?.scrollIntoView({ behavior: "smooth" })
          }
        >
          Open the workspace <span>↓</span>
        </button>
      </section>
      <section className={styles.workspace} id="workspace">
        <div className={styles.workspaceHead}>
          <div>
            <span className={styles.overline}>01 / WORKSPACE</span>
            <h2>
              Start with a<br />
              <em>reference.</em>
            </h2>
          </div>
          <p>
            For best results, upload a clear glyph sheet with visible space
            between each character.
          </p>
        </div>
        <div className={styles.grid}>
          <label
            className={`${styles.upload} ${preview ? styles.hasFile : ""}`}
          >
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => chooseFile(e.target.files?.[0])}
            />
            {preview ? (
              <img src={preview} alt="Uploaded lettering reference" />
            ) : (
              <>
                <span className={styles.uploadPlus}>+</span>
                <b>Drop your reference here</b>
                <small>PNG, JPG or WEBP · max 7.5 MB</small>
              </>
            )}{" "}
            {preview && (
              <div className={styles.fileBadge}>REFERENCE ADDED ↗</div>
            )}
          </label>
          <div className={styles.controls}>
            <div className={styles.controlTop}>
              <span className={styles.overline}>02 / MAP THE SHAPES</span>
              <span className={styles.live}>
                <i /> LIVE
              </span>
            </div>
            <label>
              CHARACTERS IN ORDER
              <input
                value={characters}
                onChange={(e) => setCharacters(e.target.value)}
                placeholder="ABC…"
              />
            </label>
            <p>
              Type the characters exactly as they appear from left to right in
              your sheet.
            </p>
            <button
              className={styles.secondary}
              onClick={analyze}
              disabled={busy || !file}
            >
              {busy ? "READING…" : "Analyze reference"} <span>↗</span>
            </button>
          </div>
        </div>
        <div className={styles.status}>
          <span>{status}</span>
          <span>{file ? file.name : "No file selected"}</span>
        </div>
      </section>
      <section className={styles.previewSection} id="process">
        <div className={styles.previewHead}>
          <span className={styles.overline}>03 / PREVIEW YOUR VOICE</span>
          <p>
            Once the shapes are mapped, test the feeling before you build the
            file.
          </p>
        </div>
        <div className={styles.previewCard}>
          <div className={styles.previewMeta}>
            <span>LIVE TYPE PREVIEW</span>
            <span>{fontReady ? "FONT READY" : "DIRECTION"}</span>
          </div>
          <div className={styles.previewWord}>{text || "Glyphly"}</div>
          <input
            className={styles.previewInput}
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="Preview text"
          />
          <div className={styles.previewFooter}>
            <span>YOUR REFERENCE / YOUR VOICE</span>
            <span>↗ EDIT TEXT</span>
          </div>
        </div>
      </section>
      <section className={styles.build} id="font">
        <div>
          <span className={styles.overline}>04 / MAKE IT USABLE</span>
          <h2>
            Build the
            <br />
            <em>font.</em>
          </h2>
        </div>
        <div>
          <p>
            Generate an installable TrueType font from the mapped glyphs. Use it
            in your design tools, websites, and the next thing you make.
          </p>
          <button
            className={styles.buildButton}
            onClick={build}
            disabled={busy || !file}
          >
            {busy
              ? "BUILDING…"
              : fontReady
                ? "DOWNLOAD AGAIN"
                : "Generate .TTF"}{" "}
            <span>↗</span>
          </button>
        </div>
      </section>
      <footer className={styles.footer}>
        <span>GLYPHLY / MADE FOR THE CURIOUS EYE</span>
        <span>REFERENCE → FONT</span>
      </footer>
    </main>
  );
}
