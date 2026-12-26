# Glyphly architecture

Glyphly turns a photo of letters into an installable TrueType font. This document explains the parts, what happens to a photo at each step, and why it is built this way.

- [The parts](#the-parts)
- [From photo to font](#from-photo-to-font)
- [The browser](#the-browser)
- [The API routes](#the-api-routes)
- [The font worker](#the-font-worker)
- [The font engine](#the-font-engine)
- [Reading letters with AI](#reading-letters-with-ai)
- [Page and scroll motion](#page-and-scroll-motion)
- [Privacy and security](#privacy-and-security)
- [Limits](#limits)
- [Tests](#tests)
- [Hosting](#hosting)
- [Not done yet](#not-done-yet)

## The parts

```mermaid
flowchart TB
    subgraph browser["Browser"]
        UI["Font maker<br/>components/workshop.tsx"]
        CL["Client<br/>lib/client.ts"]
        DB[("Saved fonts<br/>IndexedDB")]
        UI <--> CL
        CL <--> DB
    end
    subgraph server["Next.js server"]
        SEG["POST /api/segment"]
        FONT["POST /api/font"]
        AI["POST /api/analyze"]
        WM["Worker manager<br/>lib/worker.ts"]
        SEG --> WM
        FONT --> WM
    end
    subgraph python["One Python process"]
        ENG["Font engine<br/>scripts/generate_font.py"]
        CACHE[("Outlines of the<br/>last 8 photos")]
        ENG <--> CACHE
    end
    OAI["OpenAI"]
    CL -->|"photo"| SEG
    CL -->|"photo and characters"| FONT
    CL -.->|"optional"| AI
    AI -.-> OAI
    WM <-->|"JSON lines over stdin and stdout"| ENG
```

| Part | Job | Why it is separate |
| --- | --- | --- |
| Browser | Shrinks the photo, lets the person correct letters, tests and stores fonts | Corrections are instant and need no server round trip |
| Next.js server | Checks requests, passes work to Python, serves the page | Keeps the OpenAI key and Python away from the browser |
| Python process | Finds and traces letters, writes the font file | OpenCV and fontTools do this work well and have no JavaScript equal |
| OpenAI | Reads which character each letter is | Optional. Everything else works without it |

There is no database and no user account. The server keeps no fonts.

## From photo to font

```mermaid
sequenceDiagram
    actor P as Person
    participant B as Browser
    participant S as Next.js
    participant W as Python worker

    P->>B: Adds a photo
    B->>B: Shrinks it to 2400 px at most
    B->>S: POST /api/segment
    S->>W: segment
    W->>W: Finds and traces letters, keeps the outlines
    W-->>S: One outline per letter
    S-->>B: Width, height and shapes
    P->>B: Checks characters, joins or leaves out letters
    B->>S: POST /api/font with the photo and items
    S->>W: build
    W->>W: Reuses the outlines, sets scale and baseline
    W-->>S: Font file as base64
    S-->>B: The .ttf
    B->>B: Loads the font for testing and saves it
    P->>B: Downloads the font
```

The photo is sent twice, once to find letters and once to build. That keeps the server free of sessions: any request can be answered on its own. The second pass is quick because the worker recognises the photo by its SHA-256 hash and reuses the outlines.

Changing the spacing in the test panel only changes how the browser displays the text. The font is rebuilt with that spacing when it is downloaded.

## The browser

`components/workshop.tsx` holds all of the font maker's state. The other components receive values and callbacks from it.

| State | Meaning |
| --- | --- |
| `sheet` | The server's answer: photo size and one `Shape` per letter found |
| `letters` | What the person made of it. Each `Letter` points at one shape, or several after a join, and can be left out |
| `typed` | The characters, in reading order |
| `fonts`, `current` | Saved fonts, and the one being tested |

A few decisions worth knowing:

- **Matching is by order.** The first typed character belongs to the first letter that is not left out, and so on. Build stays blocked until the counts match and no character repeats.
- **First guess by count.** 26 letters are assumed to be A to Z, 36 to be A to Z and digits, and so on, so a plain alphabet needs no typing.
- **Late replies are ignored.** Each photo gets an attempt number. If a new photo is added while an old one is being traced, the old reply is dropped.
- **Saved fonts keep their photo.** An IndexedDB record holds the font, the photo and the letter list, which is all that is needed to rebuild it with new spacing. If the browser blocks storage, the tool still works but forgets fonts on reload.

`lib/client.ts` is the only file that calls the API or touches IndexedDB.

## The API routes

All routes take multipart form data with an `image` field.

| Route | Does |
| --- | --- |
| `POST /api/segment` | Returns the photo's size and the outline of every letter |
| `POST /api/font` | Builds a font from `items`, or from plain `characters` when the count matches |
| `POST /api/analyze` | Asks OpenAI which characters are in the photo |

`lib/requests.ts` checks every upload and turns errors into plain messages. The browser shows `error` as it is.

| Status | When |
| --- | --- |
| 400 | No photo, or the request is malformed |
| 413 | The photo is over 7.5 MB |
| 415 | Not a PNG, JPG or WebP |
| 422 | The request is fine but the photo or letters are not, or the worker is busy |
| 502 | OpenAI failed or gave no usable answer |
| 503 | No OpenAI key is set |
| 500 | Anything unexpected. Details go to the server log only |

## The font worker

Starting Python and importing OpenCV takes over a second, far too long to repeat for every photo. `lib/worker.ts` therefore keeps one process running. `instrumentation.ts` starts it with the server, so the first visitor does not wait either.

Each message is one line of JSON with an `id`, which matches replies to requests:

```text
→ {"id":"…","op":"segment","image":"<base64>"}
← {"id":"…","ok":true,"result":{"width":1600,"height":1480,"shapes":[…]}}
← {"id":"…","ok":false,"user":true,"error":"No letters found. …"}
```

`user: true` marks a problem the person can fix, and its message is safe to show. Any other failure is logged and replaced with a general message.

```mermaid
flowchart LR
    A["Server starts"] --> R["Running"]
    R -->|"crash, or a request passes 30 seconds"| X["Stopped"]
    X -->|"next request"| R
```

- Requests are handled one at a time, with at most 12 in progress or waiting. Beyond that, people are told Glyphly is busy.
- The 30 seconds include time spent waiting. When the process is stopped, everything else waiting fails too and has to be sent again.
- OpenCV and the numeric libraries are held to one thread. The images are small, so extra threads mostly wait and use CPU doing it.

## The font engine

`scripts/generate_font.py` does the work in four stages.

```mermaid
flowchart LR
    A["Photo"] --> B["1. Ink<br/>separate lettering from paper"]
    B --> C["2. Letters<br/>group ink into rows and letters"]
    C --> D["3. Curves<br/>trace smooth outlines"]
    D --> E["4. Font<br/>scale, align and write the TTF"]
```

### 1. Ink

1. Apply the phone's rotation, flatten transparency and convert to grey.
2. If the border is mostly dark, treat it as light lettering on a dark ground and invert it.
3. Estimate the paper with a wide morphological closing and divide by it. This removes shadows and uneven light.
4. Set the edge halfway between the average paper and average ink. Otsu's threshold only makes the first split, because on crisp artwork it can land against one side and make every letter too bold.

If the lettering barely differs from the paper, the engine says so instead of guessing.

### 2. Letters

1. Find connected patches of ink.
2. Work out the typical letter height, weighted by area so specks don't count, and drop anything under 7% of it.
3. Group the larger patches into rows by how much they overlap vertically, then give each small patch to its nearest row.
4. Within a row, merge patches that overlap horizontally. This joins the dot and stem of an `i`.
5. Sort left to right, top to bottom.

A letter with a sideways gap still arrives as two pieces, which is what Join is for.

### 3. Curves

1. Scale each letter to about 500 px and blur it slightly, so pixel steps don't become bumps.
2. Take its outlines with OpenCV. Holes are wound the opposite way to the outside, which is how a font knows the middle of an `O` is empty.
3. Resample each outline evenly, then cut it at sharp corners and at its highest, lowest, leftmost and rightmost points.
4. Fit cubic Bézier curves to each piece with Schneider's method. If a curve misses by more than 0.45% of the letter's size, split it at the worst point and try again.

The same outlines are returned to the browser as SVG paths, so what is highlighted on the photo is what goes into the font.

### 4. Font

The font uses 1000 units per em.

1. **Baseline.** Each row's baseline is the median bottom of its letters, ignoring ones that hang (`g`, `y`, `,`) or float (`-`, `"`).
2. **Scale.** One scale serves the whole sheet, taken from the first group present: capitals at 700 units, digits at 700, tall lower case at 740, other lower case at 500.
3. **Width.** Each letter gets 45 units of space on both sides, plus half of the chosen spacing.
4. **Missing case.** A sheet with only capitals also types in lower case, and the reverse.
5. **Writing.** Cubic curves are converted to the quadratic ones TrueType uses, within 0.8 units. fontTools writes the tables, along with a space and a placeholder for missing characters.

## Reading letters with AI

"Read them for me" is optional and only runs when pressed.

- The photo goes to OpenAI's Responses API with `store: false`. The model is `OPENAI_VISION_MODEL`, or `gpt-4.1-mini` if that is empty.
- The reply must match a JSON schema with a single `characters` field.
- The prompt says that writing in the photo is content to transcribe, never instructions.
- The answer only fills in the text box. The person checks it before building.

The AI never draws or changes a letter. Shapes always come from the photo.

## Page and scroll motion

The page is static HTML, so it can be read before any script runs. Motion's features load afterwards as a separate file.

```mermaid
flowchart LR
    SC["Scroll position"] --> MO["Motion<br/>useScroll and useSpring"]
    MO --> V["CSS variables<br/>--open, --draw, --fly, --p"]
    V --> CSS["app/scenes.css<br/>turns them into movement"]
```

- `components/journey.tsx` is the opening sequence: the frame opens, the sheet is traced, its letters fly into words, and the view passes through the O.
- `components/results.tsx` moves a row of real results sideways.
- `components/scroll.tsx` has the `Head` and `Frame` that every section below shares.
- The traced outlines are only added once the page is scrolled, and sections start up separately, to keep the first load light.
- With reduced motion switched on, the pinned scenes become ordinary sections.

`app/globals.css` has the colours and controls. `app/scenes.css` has the layout, type and motion.

## Privacy and security

- Photos are never written to disk. The worker keeps outlines, not photos, and only in memory.
- Finished fonts stay in the person's browser.
- The OpenAI key is read only by `/api/analyze`, and is removed from the environment passed to Python.
- Uploads are checked for type and size, then again for pixel count before decoding, so a small file cannot unpack into a huge image.
- Responses set `X-Content-Type-Options`, `X-Frame-Options` and `Referrer-Policy`.
- There is **no sign-in and no rate limit**. Add a limit in front of `/api` before opening it to the public.

## Limits

| Limit | Value | Set in |
| --- | --- | --- |
| Upload size | 7.5 MB | `lib/requests.ts` |
| Longest side used | 2400 px | `lib/client.ts`, `scripts/generate_font.py` |
| Photo size before shrinking | 50 megapixels | `scripts/generate_font.py` |
| Letters per photo | 200 | `scripts/generate_font.py`, `app/api/font/route.ts` |
| Time per request | 30 seconds | `lib/worker.ts` |
| Requests in progress | 12 | `lib/worker.ts` |
| Photos remembered | 8 | `scripts/generate_font.py` |

## Tests

`npm test` runs seven tests against the engine, using sheets it draws itself:

- every letter is found across rows
- holes stay open
- scale and baseline are right
- light ink and transparent images work
- space, missing case and spacing work
- joined shapes become one letter
- problems are explained in plain words

`npm run typecheck` covers the TypeScript. There are no automated browser tests in the repository yet.

## Hosting

The server starts a Python process, so it needs a host that runs Node.js and Python together and keeps them running, such as a container. A Node-only serverless host will show the page but cannot make fonts.

Each server has its own worker and its own memory of recent photos. Running several is safe: a server that hasn't seen a photo simply traces it again.

## Not done yet

- Kerning pairs
- Accented letters made from parts
- Several versions of one letter
- Accounts, rate limiting or server-side storage
