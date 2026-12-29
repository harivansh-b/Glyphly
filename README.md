# Glyphly

[![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![React](https://img.shields.io/badge/React-19-20232A?logo=react&logoColor=61DAFB)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white)](https://www.python.org)
[![OpenCV](https://img.shields.io/badge/OpenCV-4-5C3EE8?logo=opencv&logoColor=white)](https://opencv.org)
[![Motion](https://img.shields.io/badge/Motion-15-FFF312?logo=motion&logoColor=black)](https://motion.dev)
[![License: MIT](https://img.shields.io/badge/License-MIT-2EA44F)](LICENSE)

Turn a photo of letters into a font. Add a photo of drawn or printed letters, check the names Glyphly gave them, test the result in the browser and download an installable `.ttf`.

## Setup

You need Node.js 20.9+ and Python 3.10+.

```bash
npm install
pip install -r requirements.txt
npm run dev
```

Open `http://localhost:3000`.

No keys and no configuration: letters are read on your own server and photos go nowhere else. Set `PYTHON_BIN` if Python isn't on your path as `python` (Windows) or `python3`.

## What makes a good photo

- Dark ink on plain paper, or light on dark. Uneven light is corrected.
- A clear gap between letters, in as many rows as you like.
- Each character once. If a letter only exists in one case, it fills in for the other.

Glyphly works out which character each letter is and marks the ones it is unsure about. Click a letter to correct it, to join it with the next piece if it broke in two, or to leave out a smudge.

## How it fits together

```mermaid
flowchart LR
    P["Photo of letters"] --> B["Browser<br/>shrinks the photo"]
    B --> S["/api/segment"]
    S <--> W["Python worker<br/>finds, traces, reads, builds"]
    S --> C["Check the names,<br/>join or leave out letters"]
    C --> F["/api/font"]
    F <--> W
    F --> T["Test, save and<br/>download the TTF"]
```

The browser handles corrections, testing and saved fonts. Next.js checks each request and passes it to one long-running Python process, which traces the letters, reads them and writes the font. Nothing is stored on the server.

[architecture.md](architecture.md) explains each part in detail.

```text
app/page.tsx               The page, top to bottom
app/globals.css            Colours, controls and the workshop
app/scenes.css             Layout, type and scroll motion
app/api/segment            Photo → letter outlines and their characters
app/api/font               Photo + characters → TTF
components/workshop.tsx    Main flow and state; the other components are its parts
components/journey.tsx     Hero and the scroll sequence that follows it
components/paper.tsx       The sheet of paper that travels from section to section
components/scroll.tsx      Handwritten words and typed letters in headings
lib/site.ts                Your name and footer links
lib/worker.ts              Keeps one Python process running
lib/client.ts              Uploads, downloads and saved fonts (IndexedDB)
scripts/generate_font.py   Finds, traces and builds
scripts/letter_reader.py   Works out which character each letter is
scripts/train_reader.py    Trains the reader (only needed to change it)
scripts/make_sample.py     Draws the three sample sheets and builds their fonts
```

## API

Both routes take multipart form data with an `image` (PNG, JPG or WebP, up to 7.5 MB). Errors come back as `{ "error": "…" }`.

| Route | Other fields | Returns |
| --- | --- | --- |
| `POST /api/segment` | none | `{ width, height, shapes: [{ x, y, w, h, row, path, char, sure }] }` |
| `POST /api/font` | `characters` in reading order, or `items` as JSON `[{ "char": "A", "shapes": [0] }]`; optional `name`, `spacing` | the `.ttf` file |

## Checks

```bash
npm test
npm run typecheck
npm run build
```

## Deployment

The API routes start a Python process, so host this somewhere that runs Node and Python together, such as a container. It won't make fonts on Vercel's Node runtime. There is no sign-in or rate limiting, so add a limit in front of `/api` before opening it to the public.
