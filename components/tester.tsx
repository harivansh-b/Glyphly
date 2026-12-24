"use client";

import { useState } from "react";
import { ElasticSlider } from "./elastic-slider";

type Props = {
  family: string;
  name: string | null;
  spacing: number;
  onSpacing: (value: number) => void;
  onDownload: () => Promise<void>;
};

const PRESETS = [
  { label: "Word", text: "Hello there", size: 200 },
  { label: "Sentence", text: "Pack my box with five dozen jugs of liquid veneer.", size: 84 },
  { label: "Alphabet", text: "ABCDEFGHIJKLM NOPQRSTUVWXYZ 0123456789 &!?", size: 100 },
];

export function Tester({ family, name, spacing, onSpacing, onDownload }: Props) {
  const [text, setText] = useState(PRESETS[0].text);
  const [size, setSize] = useState(PRESETS[0].size);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await onDownload();
    } catch (problem) {
      setError((problem as Error).message);
    }
    setBusy(false);
  };

  return (
    <div className="tester">
      <div className="test-head">
        <h3>{name ?? "Marker sample"}</h3>
        {name ? (
          <button className="primary" disabled={busy} onClick={save}>
            {busy ? "Preparing…" : "Download font"}
          </button>
        ) : (
          <p>Your font takes over here once you make it.</p>
        )}
      </div>
      {error && (
        <p className="problem" role="alert">
          {error}
        </p>
      )}
      <textarea
        aria-label="Text to test"
        value={text}
        onChange={(event) => setText(event.target.value)}
        spellCheck={false}
        rows={2}
        style={{
          fontFamily: `"${family}", var(--body)`,
          fontSize: `min(${size}px, ${Math.max(9, size / 8.5)}vw)`,
          letterSpacing: `${spacing / 1000}em`,
        }}
      />
      <div className="test-controls">
        <div className="presets" role="group" aria-label="Sample text">
          {PRESETS.map((preset) => (
            <button
              key={preset.label}
              aria-pressed={text === preset.text}
              onClick={() => {
                setText(preset.text);
                setSize(preset.size);
              }}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <ElasticSlider label="Size" value={size} min={24} max={320} onChange={setSize} />
        <ElasticSlider label="Spacing" value={spacing} min={-60} max={160} step={5} onChange={onSpacing} />
      </div>
      {name && <p className="note">Spacing is saved into the download. Size isn’t.</p>}
    </div>
  );
}
