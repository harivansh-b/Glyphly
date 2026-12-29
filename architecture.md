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
        WM["Worker manager<br/>lib/worker.ts"]
        SEG --> WM
        FONT --> WM
    end
    subgraph python["One Python process"]
        ENG["Font engine<br/>scripts/generate_font.py"]
        READ["Letter reader<br/>scripts/letter_reader.py"]
        CACHE[("Outlines of the<br/>last 8 photos")]
        ENG <--> READ
        ENG <--> CACHE
    end
    CL -->|"photo"| SEG
    CL -->|"photo and characters"| FONT
    WM <-->|"JSON lines over stdin and stdout"| ENG
```

| Part | Job | Why it is separate |
| --- | --- | --- |
| Browser | Shrinks the photo, lets the person correct letters, tests and stores fonts | Corrections are instant and need no server round trip |
| Next.js server | Checks requests, passes work to Python, serves the page | Keeps Python away from the browser |
| Python process | Finds, traces and reads letters, writes the font file | OpenCV and fontTools do this work well and have no JavaScript equal |

There is no database, no user account and no outside service. The server keeps no fonts.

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
    W->>W: Finds, traces and reads letters, keeps the outlines
    W-->>S: One outline and character per letter
    S-->>B: Width, height and shapes
    P->>B: Checks the names, joins or leaves out letters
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
| `letters` | What the person made of it. Each `Letter` has a character, points at one shape, or several after a join, and can be left out |
| `selected` | The letter being corrected, if any |
| `fonts`, `current` | Saved fonts, and the one being tested |

A few decisions worth knowing:

- **Letters arrive named.** The server's reading fills in every character, and the uncertain ones are marked `sure: false` so the person only looks at those.
- **Corrections trade places.** Naming an `O` as `0` when another letter is already `0` swaps the two, because that mix-up nearly always comes in pairs. The other letter is then selected for a check.
- **Doubt doesn't block.** Build stops only for a missing or repeated character, never for an uncertain one.
- **One dock.** The bottom of the workshop holds the selected letter's tools, or the font name and build button. It never shows both.
- **Late replies are ignored.** Each photo gets an attempt number. If a new photo is added while an old one is being traced, the old reply is dropped.
- **Saved fonts keep their photo.** An IndexedDB record holds the font, the photo and the letter list, which is all that is needed to rebuild it with new spacing. If the browser blocks storage, the tool still works but forgets fonts on reload.

`lib/client.ts` is the only file that calls the API or touches IndexedDB.

## The API routes

All routes take multipart form data with an `image` field.

| Route | Does |
| --- | --- |
| `POST /api/segment` | Returns the photo's size and, for every letter, its outline, character and whether the reader is sure |
| `POST /api/font` | Builds a font from `items`, or from plain `characters` when the count matches |

`lib/requests.ts` checks every upload and turns errors into plain messages. The browser shows `error` as it is.

| Status | When |
| --- | --- |
| 400 | No photo, or the request is malformed |
| 413 | The photo is over 7.5 MB |
| 415 | Not a PNG, JPG or WebP |
| 422 | The request is fine but the photo or letters are not, or the worker is busy |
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

## Reading the letters

`scripts/letter_reader.py` works out which character each letter is. It runs on NumPy inside the same Python process, so there is no key, no network call and nothing extra to install.

```mermaid
flowchart LR
    A["Letter shapes"] --> N["Small neural network<br/>scores 81 characters"]
    P["Height and position<br/>on the line"] --> N
    N --> D["Whole-sheet decoding<br/>order, and no repeats"]
    D --> R["Character and<br/>sure or unsure"]
```

1. **Look at the shape.** Each letter is centred in a 32 px square and scored by a network of three convolutional layers and two dense ones.
2. **Look at the size.** Height and position relative to the other letters go in too. That is what separates `c` from `C`, and a comma from an apostrophe.
3. **Look at the sheet.** People write alphabets in order and draw each character once. The most likely line is found with the Viterbi algorithm, where `B` after `A` earns a bonus, and a character that comes up twice stays with its better match. This settles `O` and `0`, which can be the same shape.
4. **Admit doubt.** A letter is marked unsure when its own score is weak. The bar is lower for one that also fits its neighbours.

`scripts/train_reader.py` made the weights in `letter_reader.npz`. It draws every character from the fonts installed on the computer, once as printed and once as a single even pen stroke, then leans, stretches and wobbles them at random. Of 3,078 single characters in typefaces it had never seen, it named 94.0% correctly.

Whole sheets do better, because the order of the alphabet helps. These were drawn in nine typefaces kept out of training and went through the same code as a real photo:

| Sheet | Named correctly |
| --- | --- |
| `A–Z` | 100% |
| `a–z` | 100% |
| `A–Z 0–9` | 99.7% |
| `A–Z a–z 0–9` | 100% |
| `Aa Bb Cc …` | 91.3% |
| Capitals in random order | 84.1% |
| Everything in random order | 75.3% |

So writing the alphabet in order is worth it. Of the 162 letters it got wrong, 102 were marked for checking. Ten more sheets, where letters touched or broke apart, are not counted here.

It has not been measured on a collection of real handwriting. Very loose or joined-up writing will need more correcting.

## Page and scroll motion

The page is static HTML, so it can be read before any script runs. Motion's features load afterwards as a separate file.

```mermaid
flowchart LR
    W["Wheel, touch, keys"] --> L["Lenis<br/>eases the scroll position"]
    L --> J["journey.tsx<br/>opening sequence, with Motion"]
    L --> P["paper.tsx<br/>the way between sections"]
    J --> V["CSS variables<br/>app/scenes.css turns them into movement"]
    P --> V
    P --> T["3D transform of the sheet,<br/>colour of the ground"]
```

One sheet of paper goes through the whole page: the photo in the opening sequence, then the upload card or the letters found, the sticky note you type on, the list of saved fonts, and the card with the tagline in the footer.

- `components/journey.tsx` is the opening sequence. The photo stands up from the desk and is traced, and its letters rearrange into words on the same sheet. The photo, the outlines and the letters are separate layers, so the photo isn't painted again for every step of a line.
- `components/paper.tsx` moves the sheet between sections. There are no copies: the card you leave and the card you reach are both put on one path, back to back, and trade places when the sheet is edge-on. Every section marks its card with `data-paper`.
- A crossing starts when the bottom of a section comes into view and ends when the next one is in place. That is about one screen of ordinary scrolling, and it runs backwards too.
- The ground is one fixed layer that blends from the colour of one section to the next, and the bar follows it. Text drifts at its own depth. `--enter` and `--leave` are set on the parts that move and don't inherit, so a frame doesn't restyle whole sections.
- Tabbing to something that hasn't arrived yet goes to where it can be seen.
- `Hand` sets one word per heading in a font Glyphly made. In the opening headline, pointing at a letter turns it into its marker version.
- The traced outlines are only added once the page is scrolled, and sections start up separately, to keep the first load light.
- With reduced motion switched on, Lenis and the sheet are off and everything becomes ordinary flat sections.

`app/globals.css` has the colours and controls. `app/scenes.css` has the layout, type and motion.

## Privacy and security

- Photos are never written to disk. The worker keeps outlines, not photos, and only in memory.
- Finished fonts stay in the person's browser.
- Nothing is sent to any other service. There are no keys to leak.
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

`npm test` runs ten tests against the engine, using sheets it draws itself:

- every letter is found across rows
- holes stay open
- scale and baseline are right
- light ink and transparent images work
- space, missing case and spacing work
- joined shapes become one letter
- the three sample sheets are read without a mistake
- the reader never uses a character twice, and settles `O` and `0` by order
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
