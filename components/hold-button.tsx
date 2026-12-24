"use client";

import { useEffect, useRef, useState } from "react";

const HOLD = 900;

/** Has to be held down, so work is never lost to a stray click. */
export function HoldButton({ label, onConfirm }: { label: string; onConfirm: () => void }) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const start = () => {
    clearTimeout(timer.current);
    setHolding(true);
    timer.current = setTimeout(() => {
      setHolding(false);
      onConfirm();
    }, HOLD);
  };
  const stop = () => {
    clearTimeout(timer.current);
    setHolding(false);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  const isKey = (event: React.KeyboardEvent) => event.key === " " || event.key === "Enter";
  return (
    <button
      type="button"
      className="hold"
      data-holding={holding || undefined}
      style={{ "--hold": `${HOLD}ms` } as React.CSSProperties}
      onPointerDown={(event) => event.button === 0 && start()}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (!isKey(event)) return;
        event.preventDefault();
        if (!event.repeat) start();
      }}
      onKeyUp={(event) => isKey(event) && stop()}
      onBlur={stop}
    >
      <span>{label}</span>
      <span aria-hidden="true">{label}</span>
    </button>
  );
}
