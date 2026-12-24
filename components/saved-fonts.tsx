"use client";

import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import type { SavedFont } from "@/lib/types";
import { Frame, Head } from "./scroll";

type Props = {
  fonts: SavedFont[];
  current: string | null;
  removed: SavedFont | null;
  onOpen: (font: SavedFont) => void;
  onRemove: (font: SavedFont) => void;
  onUndo: () => void;
};

export function SavedFonts({ fonts, current, removed, onOpen, onRemove, onUndo }: Props) {
  return (
    <>
      <section id="fonts" className="saved">
        <Head title="Your fonts." lead="Kept in this browser, on this device. Swipe a row away to delete it." />
        <Frame tone="wash">
          <AnimatePresence mode="popLayout" initial={false}>
            {fonts.length === 0 ? (
              <m.p
                key="empty"
                className="none"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -16 }}
              >
                Nothing here yet. The first one you make will show up in its own lettering.
              </m.p>
            ) : (
              <m.ul key="list" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <AnimatePresence initial={false}>
                  {fonts.map((font) => (
                    <m.li
                      key={font.id}
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ type: "spring", stiffness: 420, damping: 38 }}
                    >
                      <span className="under" aria-hidden="true">
                        Delete
                      </span>
                      <m.div
                        className="row"
                        drag="x"
                        dragDirectionLock
                        dragConstraints={{ left: 0, right: 0 }}
                        dragElastic={{ left: 0.7, right: 0.04 }}
                        onDragEnd={(_, info) => {
                          if (info.offset.x < -140) onRemove(font);
                        }}
                      >
                        <span className="face" style={{ fontFamily: `"glyphly-${font.id}", var(--body)` }}>
                          {font.name}
                        </span>
                        <span className="count">
                          {font.items.length} {font.items.length === 1 ? "letter" : "letters"},{" "}
                          {new Date(font.created).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                        </span>
                        <button onClick={() => onOpen(font)} aria-current={current === font.id || undefined}>
                          {current === font.id ? "Testing" : "Test"}
                        </button>
                        <button onClick={() => onRemove(font)} aria-label={`Delete ${font.name}`}>
                          Delete
                        </button>
                      </m.div>
                    </m.li>
                  ))}
                </AnimatePresence>
              </m.ul>
            )}
          </AnimatePresence>
        </Frame>
      </section>
      <AnimatePresence>
        {removed && (
          <m.p
            className="undo"
            role="status"
            initial={{ y: 60, x: "-50%", opacity: 0 }}
            animate={{ y: 0, x: "-50%", opacity: 1 }}
            exit={{ y: 60, x: "-50%", opacity: 0 }}
          >
            Deleted “{removed.name}”<button onClick={onUndo}>Undo</button>
          </m.p>
        )}
      </AnimatePresence>
    </>
  );
}
