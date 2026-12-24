"use client";

import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import type { Shape } from "@/lib/types";

/** The person's own letters fly out when their font is ready. */
export function Burst({ shapes }: { shapes: Shape[] }) {
  if (useReducedMotion() || !shapes.length) return null;
  return (
    <div className="burst" aria-hidden="true">
      {Array.from({ length: 16 }, (_, index) => {
        const shape = shapes[(index * 7) % shapes.length];
        const angle = (index / 16) * Math.PI * 2 + (index % 3) * 0.2;
        const reach = 130 + ((index * 53) % 120);
        return (
          <m.svg
            key={index}
            viewBox={`${shape.x} ${shape.y} ${shape.w} ${shape.h}`}
            initial={{ x: 0, y: 0, scale: 0.3, opacity: 1, rotate: 0 }}
            animate={{
              x: Math.cos(angle) * reach * 1.6,
              y: [0, Math.sin(angle) * reach - 50, Math.sin(angle) * reach + 60],
              scale: 1,
              opacity: [1, 1, 0],
              rotate: (index % 2 ? 1 : -1) * (60 + index * 9),
            }}
            transition={{
              duration: 1.3,
              ease: [0.15, 0.7, 0.3, 1],
              opacity: { duration: 1.3, times: [0, 0.6, 1], ease: "linear" },
            }}
          >
            <path d={shape.path} />
          </m.svg>
        );
      })}
    </div>
  );
}
