# Glyphly Architecture

## Product flow

## System architecture

```mermaid
flowchart LR
    U[User] --> UI[Next.js ToolShell]
    UI --> UP[Reference upload]
    UI --> PRE[Live type preview]
    UI --> API1[POST /api/analyze]
    UI --> API2[POST /api/font]

    API1 --> VALIDATE1[Validate data URL and size]
    VALIDATE1 --> VISION[OpenAI Responses API\nimage understanding]
    VISION --> JSON[Structured style recommendation]
    JSON --> UI

    API2 --> VALIDATE2[Validate multipart image\nand character order]
    VALIDATE2 --> TMP[Temporary workspace]
    TMP --> WORKER[Python font worker]
    WORKER --> CV[OpenCV preprocessing\nthreshold + segmentation]
    CV --> TRACE[Contour extraction]
    TRACE --> FT[fontTools glyph builder]
    FT --> TTF[TrueType font attachment]
    TTF --> UI
```

```text
┌─────────────────────────────────────────────────────────────┐
│ Browser: Glyphly ToolShell                                 │
│                                                             │
│  Upload glyph sheet → enter character order → build font    │
│  Preview text → download glyphly-recreation.ttf             │
└───────────────┬───────────────────────────────┬─────────────┘
                │                               │
                │ optional style analysis       │ font generation
                ▼                               ▼
┌──────────────────────────┐       ┌──────────────────────────┐
│ POST /api/analyze        │       │ POST /api/font            │
│                          │       │                           │
│ Next.js route            │       │ Next.js route              │
│ validates image payload  │       │ validates multipart input  │
└──────────────┬───────────┘       └──────────────┬────────────┘
               │                                  │
               ▼                                  ▼
┌──────────────────────────┐       ┌──────────────────────────┐
│ OpenAI Responses API     │       │ Python font worker         │
│                          │       │                           │
│ image → structured style │       │ OpenCV: threshold + split  │
│ recommendations          │       │ fontTools: outlines → TTF  │
└──────────────────────────┘       └──────────────┬────────────┘
                                                  │
                                                  ▼
                                      glyphly-recreation.ttf
```

## Runtime boundaries

- `app/tool-shell.tsx` is the only active product UI. It owns upload state, preview text, status messaging, and download actions.
- `app/tool-shell.module.css` contains component-scoped layout and interaction styles.
- `app/globals.css` contains base document styles and font imports.
- `app/theme.css` contains the shared brand palette, section treatment, logo treatment, footer, and motion layer.
- `app/api/analyze/route.ts` is an optional AI-assisted style-reading endpoint. The API key never reaches the browser.
- `app/api/font/route.ts` is the font-generation boundary. It writes the upload to a temporary directory, invokes `scripts/generate_font.py`, streams the TTF back, and removes temporary files.
- `scripts/generate_font.py` is deterministic and independent of the UI. It expects one horizontal row of separated glyphs and a matching character string.

## ML and font-generation architecture

The current system separates probabilistic interpretation from deterministic font construction. The model may suggest what the reference means stylistically, but the font worker is responsible for producing the file.

```mermaid
flowchart TD
    IMG[Uploaded glyph sheet] --> NORM[Input normalization]
    NORM --> BIN[Grayscale + threshold]
    BIN --> ROW[Row detection]
    ROW --> GLYPH[Glyph segmentation]
    GLYPH --> CONTOUR[Contour extraction]
    CONTOUR --> CLEAN[Outline cleanup\nscale + baseline normalization]
    CLEAN --> PEN[TTGlyphPen paths]
    PEN --> METRICS[Advance width + vertical metrics]
    METRICS --> FONT[TTF / OpenType output]

    IMG -. optional .-> VISION[Vision model]
    VISION --> OCR[Suggested text and style]
    OCR -. user confirms .-> GLYPH
```

### ML responsibilities

1. **Reference understanding** — identify visible text, likely style family, ink color, slant, and weight.
2. **Human confirmation** — keep character order explicit because OCR can confuse similar glyphs such as `O/0`, `I/l/1`, and `S/5`.
3. **Deterministic tracing** — segment and trace the supplied glyphs without hallucinating missing characters.
4. **Font construction** — normalize outlines, assign metrics, build the character map, and emit a TTF.

### Planned production ML pipeline

```mermaid
sequenceDiagram
    participant B as Browser
    participant N as Next.js API
    participant V as Vision model
    participant Q as Job queue
    participant W as Font worker
    participant S as Object storage

    B->>N: Upload reference + character order
    N->>N: Validate type, size, and request limits
    N->>V: Send image with store=false
    V-->>N: Structured OCR/style hints
    N-->>B: Show suggestions for confirmation
    B->>N: Confirm and request font build
    N->>Q: Enqueue font-generation job
    Q->>W: Process normalized image
    W->>W: Segment, trace, normalize, build TTF
    W->>S: Store generated font and metadata
    S-->>B: Signed download URL
```

## Request contracts

### Style analysis

`POST /api/analyze`

```json
{
  "image": "data:image/png;base64,..."
}
```

Returns a structured recommendation with `suggestedText`, `style`, `weight`, `tracking`, `slant`, `dominantColor`, and `summary`.

### Font generation

`POST /api/font` as `multipart/form-data`

- `image`: reference glyph sheet
- `characters`: left-to-right character order, for example `ABC123`

Returns an `application/octet-stream` TrueType font attachment.

## Deployment notes

The Next.js UI and analysis route are Vercel-compatible. The font route requires a runtime with Python, OpenCV, Pillow, and fontTools. For production deployment, run the Python worker in a Python-capable service or container and keep the Next.js route as the authenticated upload/proxy boundary.

## Next engineering steps

1. Add multi-row glyph-sheet segmentation.
2. Add OCR-assisted character mapping with an explicit user confirmation step.
3. Improve contour tracing to preserve counters and interior holes.
4. Add advance-width and kerning controls.
5. Persist projects and generated fonts in object storage.
