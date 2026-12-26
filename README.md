# Glyphly

Turn a photo of letters into a font. Add a photo of drawn or printed letters, check the characters, test the result in the browser and download an installable `.ttf`.

## Setup

You need Node.js 20.9+ and Python 3.10+.

```bash
npm install
pip install -r requirements.txt
npm run dev
```

Open `http://localhost:3000`.

Everything works without configuration. To turn on "Read them for me", copy `.env.example` to `.env.local` and set `OPENAI_API_KEY`. That button sends the photo to OpenAI; nothing else does. Set `PYTHON_BIN` if Python isn't on your path as `python` (Windows) or `python3`.

## What makes a good photo

- Dark ink on plain paper, or light on dark. Uneven light is corrected.
- A clear gap between letters, in as many rows as you like.
- Each character once. If a letter only exists in one case, it fills in for the other.

If a letter breaks into pieces, select them and choose Join. If a smudge is picked up, choose Leave out.

## How it fits together

See [architecture.md](architecture.md).

```text
app/page.tsx               The page, top to bottom
app/scenes.css             Layout, type and scroll motion
app/api/segment            Photo → letter outlines
app/api/font               Photo + characters → TTF
app/api/analyze            Photo → characters (optional, OpenAI)
components/workshop.tsx    Main flow and state; the other components are its parts
components/journey.tsx     Hero and the scroll sequence that follows it
components/scroll.tsx      Shared heading and frame used by every section
lib/site.ts                Your name and footer links
lib/worker.ts              Keeps one Python process running
lib/client.ts              Uploads, downloads and saved fonts (IndexedDB)
scripts/generate_font.py   Finds, traces and builds
scripts/make_sample.py     Draws the three sample sheets and builds their fonts
```

## API

All three routes take multipart form data with an `image` (PNG, JPG or WebP, up to 7.5 MB). Errors come back as `{ "error": "…" }`.

| Route | Other fields | Returns |
| --- | --- | --- |
| `POST /api/segment` | none | `{ width, height, shapes: [{ x, y, w, h, row, path }] }` |
| `POST /api/font` | `characters` in reading order, or `items` as JSON `[{ "char": "A", "shapes": [0] }]`; optional `name`, `spacing` | the `.ttf` file |
| `POST /api/analyze` | optional `count` | `{ characters }` |

## Checks

```bash
npm test
npm run typecheck
npm run build
```

## Deployment

The API routes start a Python process, so host this somewhere that runs Node and Python together, such as a container. It won't make fonts on Vercel's Node runtime. There is no sign-in or rate limiting, so add a limit in front of `/api` before opening it to the public, especially with an OpenAI key set.
