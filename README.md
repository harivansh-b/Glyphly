# Glyphly

Glyphly turns found lettering into a usable font. Upload a glyph sheet, map the character order, preview the direction, and download an installable `.ttf` file.

## Architecture

See [architecture.md](architecture.md) for the system diagram, request contracts, runtime boundaries, and deployment notes.

The architecture document includes Mermaid diagrams for the system flow, ML/font pipeline, and production job sequence.

```text
Browser (ToolShell)
  ├─ reference upload + character order
  ├─ POST /api/analyze ── OpenAI Responses API (optional style read)
  └─ POST /api/font ───── Python worker
                            ├─ OpenCV: threshold + glyph segmentation
                            └─ fontTools: contours → TrueType font
```

The active UI lives in `app/tool-shell.tsx`. Its CSS module owns the tool layout and the global CSS files provide the brand palette, typography, motion, header, footer, and responsive behavior.

## Project structure

```text
app/
  api/analyze/route.ts       Optional image/style analysis endpoint
  api/font/route.ts          Multipart glyph-sheet → TTF endpoint
  globals.css                Base styles and font imports
  layout.tsx                 Metadata, global styles, and ToolShell mount
  page.tsx                   App Router root route placeholder
  tool-shell.tsx             Main product workflow
  tool-shell.module.css      Tool-specific layout and interaction styles
  *.css                      Brand, motion, responsive, and cascade layers
public/
  favicon-clean.svg          Browser icon
  glyphly-mark-clean.svg     Header logo mark
scripts/
  generate_font.py           OpenCV + fontTools font generation worker
```

## Local setup

Requirements: Node.js/npm and Python 3.13+ with `opencv-python`, `Pillow`, and `fonttools` available.

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Environment

Copy `.env.example` to `.env.local`:

```env
OPENAI_API_KEY=your_key_here
OPENAI_VISION_MODEL=gpt-4.1-mini
```

The key is used only by the server-side analysis route. Never expose it in client code or commit `.env.local`.

## Input format

For font generation, upload one clearly separated horizontal row of glyphs and enter the matching character order. For example:

```text
Image:  A     B     C     D
Input:  ABCD
```

The current tracer is intentionally deterministic and works best with high-contrast, single-row glyph sheets. Multi-row layouts, automatic character recognition, spacing refinement, kerning, and alternate glyphs are planned next.

## API

### `POST /api/analyze`

Accepts JSON containing a base64 image data URL. Returns structured lettering recommendations. Requires `OPENAI_API_KEY`; requests use `store: false`.

### `POST /api/font`

Accepts multipart form data:

- `image`: glyph-sheet file
- `characters`: characters in left-to-right order

Returns `glyphly-recreation.ttf` as an attachment.

## Deployment

The Next.js UI can be deployed to Vercel. The `/api/font` route requires a Node runtime with Python, OpenCV, Pillow, and fontTools available; for production, deploy that worker to a Python-capable service and point the route at it, or package the worker in a container. Add the environment variables from `.env.example` in the deployment platform.

## Verification

```bash
npx tsc --noEmit
npm run build
```
