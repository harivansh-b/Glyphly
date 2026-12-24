"use client";

import { animate, useMotionValue, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { useId } from "react";

type Props = {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
};

/** A native range input whose track stretches when you drag past either end. */
export function ElasticSlider({ label, value, min, max, step = 1, onChange }: Props) {
  const id = useId();
  const still = useReducedMotion();
  const stretch = useMotionValue(1);
  const originX = useMotionValue(0);
  const release = () => {
    animate(stretch, 1, { type: "spring", stiffness: 420, damping: 14 });
  };
  return (
    <div className="slider">
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id}>{value}</output>
      <m.div style={{ scaleX: stretch, originX }}>
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          style={{ "--at": `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties}
          onChange={(event) => onChange(Number(event.target.value))}
          onPointerMove={(event) => {
            if (still || !event.buttons) return;
            const box = event.currentTarget.closest(".slider")!.getBoundingClientRect();
            const past = Math.max(box.left - event.clientX, event.clientX - box.right, 0);
            originX.set(event.clientX > box.right ? 0 : 1);
            stretch.set(1 + 0.09 * (1 - Math.exp(-past / 90)));
          }}
          onPointerUp={release}
          onPointerCancel={release}
        />
      </m.div>
    </div>
  );
}
