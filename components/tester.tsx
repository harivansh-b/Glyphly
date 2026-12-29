"use client";

import { useState } from "react";
import { ElasticSlider } from "./elastic-slider";
import { Hand } from "./scroll";

type Props = {
  family: string;
  name: string | null;
  /** Which sample font is showing when there is no font yet. */
  sample: string;
  spacing: number;
  onSpacing: (value: number) => void;
  onDownload: () => Promise<void>;
};

/** Things people want their handwriting on. Size is a percentage of the thing's width. */
const THINGS = [
  { id: "note", label: "Sticky note", text: "Gone to buy more pens", size: 15 },
  { id: "card", label: "Card", text: "Happy birthday, you!", size: 13 },
  { id: "poster", label: "Poster", text: "Open till late", size: 24 },
];

export function Tester({ family, name, sample, spacing, onSpacing, onDownload }: Props) {
  const [thing, setThing] = useState(THINGS[0]);
  const [text, setText] = useState(THINGS[0].text);
  const [size, setSize] = useState(THINGS[0].size);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await onDownload();
      setSaved(name);
    } catch (problem) {
      setError((problem as Error).message);
    }
    setBusy(false);
  };
  const pick = (next: (typeof THINGS)[number]) => {
    // Someone's own words stay when they try them on something else.
    if (THINGS.some((other) => other.text === text)) setText(next.text);
    setThing(next);
    setSize(next.size);
  };

  return (
    <div className="tester">
      <header>
        <h2>
          <Hand font="nib">Write</Hand> something.
        </h2>
        {name ? (
          <div className="mine">
            <h3>{name}</h3>
            <button className="primary" disabled={busy} onClick={save}>
              {busy ? "Preparing…" : "Download font"}
            </button>
            {error && (
              <p className="problem" role="alert">
                {error}
              </p>
            )}
            <p className="note" role="status">
              {saved === name
                ? "Downloaded. Open the file, choose Install, then pick it in any app that has a font menu."
                : "It installs like any other font, on Windows, Mac or Linux."}
            </p>
          </div>
        ) : (
          <p className="lead">
            Click and type. This is our {sample.toLowerCase()} sample; once you make your font, it writes in your hand.
          </p>
        )}
      </header>
      <div className="thing" data-kind={thing.id} data-paper="">
        <div className="surface" key={thing.id}>
          <textarea
            aria-label="Text to test"
            value={text}
            onChange={(event) => setText(event.target.value)}
            spellCheck={false}
            rows={2}
            style={{
              fontFamily: `"${family}", var(--body)`,
              fontSize: `${size}cqw`,
              letterSpacing: `${spacing / 1000}em`,
            }}
          />
        </div>
      </div>
      <div className="test-controls">
        <div className="presets" role="group" aria-label="Write on">
          {THINGS.map((other) => (
            <button key={other.id} aria-pressed={thing.id === other.id} onClick={() => pick(other)}>
              {other.label}
            </button>
          ))}
        </div>
        <ElasticSlider label="Size" value={size} min={4} max={36} onChange={setSize} />
        <ElasticSlider label="Spacing" value={spacing} min={-60} max={160} step={5} onChange={onSpacing} />
        {name && <p className="note">Spacing is saved into the download. Size isn’t.</p>}
      </div>
    </div>
  );
}
