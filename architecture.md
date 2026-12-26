# Glyphly architecture

```mermaid
flowchart LR
    P[Photo] --> C[Browser: shrink to 2400 px]
    C --> S[POST /api/segment]
    S --> W[Python worker]
    W --> O[Letter outlines]
    O --> U[Person checks characters,\njoins or leaves out letters]
    U --> F[POST /api/font]
    F --> W
    W --> T[TTF]
    T --> B[Test, save in browser, download]
    U -. optional .-> A[POST /api/analyze] -. OpenAI .-> U
```

## The worker

`scripts/generate_font.py` runs as one long-lived process, because importing OpenCV takes over a second. `lib/worker.ts` starts it with the server (`instrumentation.ts`) and exchanges one JSON message per line over stdin and stdout. A request that runs past 30 seconds kills the process, and the next request starts a new one. Requests run one at a time, with up to 12 waiting. The numeric libraries are held to one thread, since their idle threads cost more CPU than they saved.

It keeps the outlines of the last 8 photos in memory, keyed by hash, so building after tracing is quick. Photos are never written to disk.

1. **Ink.** Apply phone rotation, flatten transparency, flip light-on-dark, divide out shadows, then threshold.
2. **Letters.** Connected components are grouped into rows, then merged when they overlap horizontally (the dot and stem of an `i`).
3. **Curves.** Each contour is split at corners and extremes, then fitted with cubic Béziers. Holes are kept and wound the opposite way.
4. **Font.** The characters decide the scale (capitals are 700 units) and each row's baseline, so `g` hangs and `A` sits. Curves become quadratic for TrueType.

## The browser

`app/page.tsx` is static HTML. Scroll position is passed to CSS as variables (`--open`, `--draw`, `--fly`), and `app/scenes.css` turns them into movement. Every section uses the same `Head` and `Frame` from `components/scroll.tsx`. `components/workshop.tsx` holds the state. Motion's features load after the page does, and all movement respects the reduced-motion setting. Saved fonts stay in IndexedDB with their photo, so spacing can be rebuilt later.

## Not done yet

- Kerning pairs
- Accented letters made from parts
- Several versions of one letter
- Accounts, rate limiting or server-side storage
