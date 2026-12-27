"""Glyphly font worker: finds letters in a photo, traces them, builds a TrueType font.

Two ways to run it:

  python generate_font.py --serve
      Long-lived worker. Reads one JSON request per line on stdin and writes one
      JSON response per line on stdout. This is what the Next.js routes use.

  python generate_font.py --image sheet.png --characters ABC --output font.ttf
      One-off build, handy for debugging.
"""

import argparse
import base64
import hashlib
import io
import json
import os
import re
import sys
from collections import OrderedDict

# The arrays here are small, so extra maths threads only spin and starve everything else.
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("OMP_NUM_THREADS", "1")

import cv2
import numpy as np
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from PIL import Image, ImageOps

import letter_reader

cv2.setNumThreads(1)

MAX_PIXELS = 50_000_000
MAX_SIDE = 2400
MAX_SHAPES = 200
UNITS = 1000
CAP_HEIGHT = 700
SIDE_BEARING = 45

DESCENDERS = set("gjpqyQJ,;()[]{}|@$/\\_")
FLOATING = set("\"'`*^~-+=<>\u2013\u2014\u2018\u2019\u201c\u201d\u00b0\u00b7")


class UserError(Exception):
    """A problem the person can fix. The message is shown to them as is."""


# --------------------------------------------------------------- image → ink


def load_gray(data):
    try:
        image = Image.open(io.BytesIO(data))
        if image.width * image.height > MAX_PIXELS:
            raise UserError("That photo is too large. Use one under 50 megapixels.")
        image = ImageOps.exif_transpose(image)
        if image.mode in ("RGBA", "LA", "PA") or "transparency" in image.info:
            rgba = image.convert("RGBA")
            pixels = np.asarray(rgba)
            solid = pixels[pixels[..., 3] > 128][:, :3]
            light_ink = len(solid) > 0 and solid.mean() > 160
            ground = Image.new("RGBA", rgba.size, "black" if light_ink else "white")
            image = Image.alpha_composite(ground, rgba)
        gray = np.asarray(image.convert("L"))
    except UserError:
        raise
    except Exception as error:
        raise UserError("That file could not be opened as an image.") from error
    scale = MAX_SIDE / max(gray.shape)
    if scale < 1:
        gray = cv2.resize(gray, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    return gray


def ink_map(gray):
    """Return (ink, threshold): ink is bright where the lettering is."""
    _, dark = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    border = np.concatenate([dark[0], dark[-1], dark[:, 0], dark[:, -1]])
    if border.mean() > 127:  # light lettering on a dark ground
        gray = 255 - gray

    # Even out shadows: estimate the paper with a wide closing, then divide by it.
    small_scale = min(1.0, 300 / max(gray.shape))
    small = cv2.resize(gray, None, fx=small_scale, fy=small_scale, interpolation=cv2.INTER_AREA)
    kernel = max(9, min(small.shape) // 3) | 1
    paper = cv2.morphologyEx(small, cv2.MORPH_CLOSE, np.ones((kernel, kernel), np.uint8))
    paper = cv2.GaussianBlur(paper, (0, 0), max(kernel / 4, 1))
    paper = cv2.resize(paper, (gray.shape[1], gray.shape[0]), interpolation=cv2.INTER_LINEAR)
    flat = np.clip(gray.astype(np.float32) / np.maximum(paper, 1) * 255, 0, 255)
    ink = 255 - flat.astype(np.uint8)
    spread = np.percentile(ink, 99.8) - np.percentile(ink, 20)
    if spread < 40:
        raise UserError("No lettering stood out. Try a photo with darker ink or a plainer background.")
    split, _ = cv2.threshold(ink, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    # Otsu can sit right against one side (0 on crisp art), which would fatten the
    # letters. Edges belong halfway between the paper and the ink.
    level = (float(ink[ink <= split].mean()) + float(ink[ink > split].mean())) / 2
    return ink, level


# ------------------------------------------------------------ ink → letters


def overlap(a0, a1, b0, b1):
    return min(a1, b1) - max(a0, b0)


def find_letters(ink, level):
    """Group ink into letters, in reading order. Handles many rows, dots and accents."""
    mask = (ink > level).astype(np.uint8)
    _, labels, stats, _ = cv2.connectedComponentsWithStats(mask, connectivity=8)
    parts = [
        dict(ids=[i], x0=int(x), y0=int(y), x1=int(x + w), y1=int(y + h), area=int(area))
        for i, (x, y, w, h, area) in enumerate(stats)
        if i > 0 and max(w, h) >= 4 and area >= 8
    ]
    if not parts:
        raise UserError("No letters found. Try a sharper photo with darker ink.")

    def height(p):
        return p["y1"] - p["y0"]

    # Weight by area so specks never decide what "letter sized" means.
    ordered = sorted(parts, key=height)
    running = np.cumsum([p["area"] for p in ordered])
    typical = height(ordered[int(np.searchsorted(running, running[-1] / 2))])
    parts = [p for p in parts if max(height(p), p["x1"] - p["x0"]) >= typical * 0.07]
    main = [p for p in parts if height(p) >= typical * 0.45]
    small = [p for p in parts if height(p) < typical * 0.45]

    rows = []
    for part in sorted(main, key=lambda p: p["y0"] + p["y1"]):
        for row in reversed(rows):
            shared = overlap(row["y0"], row["y1"], part["y0"], part["y1"])
            if shared > 0.4 * min(height(part), row["y1"] - row["y0"]):
                row["parts"].append(part)
                tops = [p["y0"] for p in row["parts"]]
                ends = [p["y1"] for p in row["parts"]]
                row["y0"], row["y1"] = float(np.median(tops)), float(np.median(ends))
                break
        else:
            rows.append(dict(y0=part["y0"], y1=part["y1"], parts=[part]))
    for part in small:
        middle = (part["y0"] + part["y1"]) / 2
        near = min(rows, key=lambda r: max(r["y0"] - middle, middle - r["y1"], 0))
        if max(near["y0"] - middle, middle - near["y1"], 0) < typical * 0.6:
            near["parts"].append(part)

    letters = []
    for index, row in enumerate(sorted(rows, key=lambda r: r["y0"])):
        merged = []
        for part in sorted(row["parts"], key=lambda p: p["x0"]):
            last = merged[-1] if merged else None
            if last:
                shared = overlap(last["x0"], last["x1"], part["x0"], part["x1"])
                narrow = min(last["x1"] - last["x0"], part["x1"] - part["x0"])
                if shared > 0.35 * narrow:
                    last["ids"] += part["ids"]
                    for key, pick in (("x0", min), ("y0", min), ("x1", max), ("y1", max)):
                        last[key] = pick(last[key], part[key])
                    continue
            merged.append(dict(part, ids=list(part["ids"])))
        for letter in merged:
            letter["row"] = index
        letters += merged
    if len(letters) > MAX_SHAPES:
        raise UserError("That photo has too much detail to pick out letters. Crop it to just the lettering.")
    return letters, labels


# --------------------------------------------------------- letters → curves


def unit(vector):
    length = np.hypot(*vector)
    return vector / length if length > 1e-9 else np.array([1.0, 0.0])


def bezier(ctrl, t):
    t = t[:, None]
    s = 1 - t
    return s**3 * ctrl[0] + 3 * s * s * t * ctrl[1] + 3 * s * t * t * ctrl[2] + t**3 * ctrl[3]


def solve_cubic(pts, t, start, end):
    """Least-squares handles for fixed end points and tangents (Schneider, 1990)."""
    s = 1 - t
    b1, b2 = 3 * s * s * t, 3 * s * t * t
    a1, a2 = b1[:, None] * start, b2[:, None] * end
    base = (s**3 + b1)[:, None] * pts[0] + (t**3 + b2)[:, None] * pts[-1]
    rest = pts - base
    c00, c01, c11 = (a1 * a1).sum(), (a1 * a2).sum(), (a2 * a2).sum()
    x0, x1 = (a1 * rest).sum(), (a2 * rest).sum()
    det = c00 * c11 - c01 * c01
    chord = np.hypot(*(pts[-1] - pts[0]))
    left = right = chord / 3
    if abs(det) > 1e-9:
        left, right = (x0 * c11 - x1 * c01) / det, (c00 * x1 - c01 * x0) / det
        limit = max(chord * 3, 1e-6)
        if not (1e-3 * chord < left < limit and 1e-3 * chord < right < limit):
            left = right = chord / 3
    return np.array([pts[0], pts[0] + start * left, pts[-1] + end * right, pts[-1]])


def fit(pts, start, end, tolerance, depth=0):
    chord = pts[-1] - pts[0]
    length = np.hypot(*chord)
    if len(pts) <= 2:
        return [("L", pts[-1])]
    if length > 1e-6:
        away = np.abs((pts[:, 0] - pts[0, 0]) * chord[1] - (pts[:, 1] - pts[0, 1]) * chord[0]) / length
        if away.max() < tolerance * 0.7:
            return [("L", pts[-1])]
    steps = np.hypot(*np.diff(pts, axis=0).T)
    t = np.concatenate([[0], np.cumsum(steps)])
    t /= t[-1]
    for _ in range(3):
        ctrl = solve_cubic(pts, t, start, end)
        gap = bezier(ctrl, t) - pts
        errors = np.hypot(gap[:, 0], gap[:, 1])
        worst = int(errors.argmax())
        if errors[worst] < tolerance:
            return [("C", ctrl[1], ctrl[2], ctrl[3])]
        if errors[worst] > tolerance * 4:
            break
        s = 1 - t  # one Newton step towards the nearest point on the curve
        d1 = 3 * (
            (s * s)[:, None] * (ctrl[1] - ctrl[0])
            + (2 * s * t)[:, None] * (ctrl[2] - ctrl[1])
            + (t * t)[:, None] * (ctrl[3] - ctrl[2])
        )
        d2 = 6 * (s[:, None] * (ctrl[2] - 2 * ctrl[1] + ctrl[0]) + t[:, None] * (ctrl[3] - 2 * ctrl[2] + ctrl[1]))
        slope = (d1 * d1).sum(1) + (gap * d2).sum(1)
        t = np.clip(t - np.where(np.abs(slope) > 1e-9, (gap * d1).sum(1) / slope, 0), 0, 1)
        t = np.maximum.accumulate(t)
        t[0], t[-1] = 0, 1
    if depth > 12:
        return [("L", pts[-1])]
    split = min(max(worst, 1), len(pts) - 2)
    reach = 3
    through = unit(pts[max(split - reach, 0)] - pts[min(split + reach, len(pts) - 1)])
    return fit(pts[: split + 1], start, through, tolerance, depth + 1) + fit(
        pts[split:], -through, end, tolerance, depth + 1
    )


def trace_contour(points, size):
    """Turn a closed pixel contour into lines and cubic curves."""
    loop = np.vstack([points, points[:1]]).astype(float)
    distance = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(loop, axis=0).T))])
    count = int(np.clip(distance[-1] / (size / 100), 24, 1000))
    at = np.linspace(0, distance[-1], count, endpoint=False)
    pts = np.stack([np.interp(at, distance, loop[:, 0]), np.interp(at, distance, loop[:, 1])], 1)

    reach = 3
    before = pts - np.roll(pts, reach, 0)
    after = np.roll(pts, -reach, 0) - pts
    turn = np.abs(np.arctan2(before[:, 0] * after[:, 1] - before[:, 1] * after[:, 0], (before * after).sum(1)))
    peak = np.max([np.roll(turn, k) for k in range(-reach, reach + 1)], axis=0)
    corners = []
    for index in np.flatnonzero((turn > np.radians(48)) & (turn >= peak)):
        if not corners or index - corners[-1] > reach:
            corners.append(int(index))
    smooth_breaks = set()
    for index in (pts[:, 1].argmin(), pts[:, 0].argmax(), pts[:, 1].argmax(), pts[:, 0].argmin()):
        ring = [min(abs(index - c), count - abs(index - c)) for c in corners]
        if not ring or min(ring) > reach * 3:
            smooth_breaks.add(int(index))
    breaks = sorted(set(corners) | smooth_breaks)
    if len(breaks) < 2:
        breaks = sorted({breaks[0], (breaks[0] + count // 2) % count})

    tolerance = size * 0.0045
    segments = []
    for a, b in zip(breaks, breaks[1:] + [breaks[0] + count]):
        run = pts[np.arange(a, b + 1) % count]
        look = min(3, len(run) - 1)

        def tangent(index, inward):
            if index % count in smooth_breaks:
                along = pts[(index + 3) % count] - pts[(index - 3) % count]
                along = np.array([along[0], 0.0]) if abs(along[0]) > abs(along[1]) else np.array([0.0, along[1]])
                return unit(along if inward == 1 else -along)
            return unit(run[look] - run[0]) if inward == 1 else unit(run[-1 - look] - run[-1])

        segments += fit(run, tangent(a, 1), tangent(b, -1), tolerance)
    return pts[breaks[0]], segments


def trace_letter(ink, level, labels, letter):
    pad = 4
    y0, y1 = max(letter["y0"] - pad, 0), min(letter["y1"] + pad, ink.shape[0])
    x0, x1 = max(letter["x0"] - pad, 0), min(letter["x1"] + pad, ink.shape[1])
    own = np.isin(labels[y0:y1, x0:x1], letter["ids"]).astype(np.uint8)
    own = cv2.dilate(own, np.ones((3, 3), np.uint8))
    crop = cv2.copyMakeBorder(ink[y0:y1, x0:x1] * own, pad, pad, pad, pad, cv2.BORDER_CONSTANT)
    size = max(letter["y1"] - letter["y0"], letter["x1"] - letter["x0"])
    zoom = float(np.clip(500 / size, 0.5, 5))
    big = cv2.resize(crop, None, fx=zoom, fy=zoom, interpolation=cv2.INTER_CUBIC if zoom > 1 else cv2.INTER_AREA)
    big = cv2.GaussianBlur(big, (0, 0), max(0.7 * zoom, 0.8))
    solid = (big > level).astype(np.uint8)
    contours, tree = cv2.findContours(solid, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    origin = np.array([x0 - pad, y0 - pad], float)
    traced = []
    for contour, node in zip(contours, tree[0] if tree is not None else []):
        points = contour.reshape(-1, 2)
        if len(points) < 12 or cv2.contourArea(contour) < (size * zoom * 0.02) ** 2:
            continue
        hole = node[3] >= 0
        x, y = points[:, 0].astype(float), points[:, 1].astype(float)
        turning = (x * np.roll(y, -1) - np.roll(x, -1) * y).sum()
        if (turning > 0) == hole:  # outlines and counters must wind opposite ways
            points = points[::-1]
        start, segments = trace_contour(points, size * zoom)

        def place(p):
            return (p + 0.5) / zoom - 0.5 + origin + 0.5

        traced.append((place(start), [(s[0], *[place(p) for p in s[1:]]) for s in segments]))
    return traced


def svg_path(contours):
    def pair(p):
        return f"{p[0]:.1f} {p[1]:.1f}"

    out = []
    for start, segments in contours:
        out.append("M" + pair(start))
        out += [s[0] + " ".join(pair(p) for p in s[1:]) for s in segments]
        out.append("Z")
    return "".join(out)


# ------------------------------------------------------------------ requests

_cache = OrderedDict()  # image hash → traced outlines. The photo itself is never kept.


def read_sheet(data):
    key = hashlib.sha256(data).hexdigest()
    if key in _cache:
        _cache.move_to_end(key)
        return _cache[key]
    gray = load_gray(data)
    ink, level = ink_map(gray)
    letters, labels = find_letters(ink, level)
    for letter in letters:
        letter["contours"] = trace_letter(ink, level, labels, letter)
    letters = [letter for letter in letters if letter["contours"]]
    if not letters:
        raise UserError("No letters found. Try a sharper photo with darker ink.")
    masks = [
        np.isin(labels[letter["y0"] : letter["y1"], letter["x0"] : letter["x1"]], letter["ids"]) for letter in letters
    ]
    for letter, char, sure in zip(letters, *letter_reader.read(letters, masks)):
        letter["char"], letter["sure"] = char, sure
    sheet = dict(width=gray.shape[1], height=gray.shape[0], letters=letters)
    _cache[key] = sheet
    while len(_cache) > 8:
        _cache.popitem(last=False)
    return sheet


def segment(data):
    sheet = read_sheet(data)
    return dict(
        width=sheet["width"],
        height=sheet["height"],
        shapes=[
            dict(
                x=letter["x0"],
                y=letter["y0"],
                w=letter["x1"] - letter["x0"],
                h=letter["y1"] - letter["y0"],
                row=letter["row"],
                path=svg_path(letter["contours"]),
                char=letter["char"],
                sure=letter["sure"],
            )
            for letter in sheet["letters"]
        ],
    )


def vertical_fit(glyphs):
    """Work out one scale for the sheet and a baseline for each row."""

    def box(glyph):
        return glyph["y0"], glyph["y1"]

    baselines = {}
    for row in {g["row"] for g in glyphs}:
        members = [g for g in glyphs if g["row"] == row]
        sitting = [g["y1"] for g in members if g["char"] not in DESCENDERS and g["char"] not in FLOATING]
        if sitting:
            baselines[row] = float(np.median(sitting))
        else:
            hanging = [g for g in members if g["char"] not in FLOATING] or members
            baselines[row] = float(np.median([y1 - 0.27 * (y1 - y0) for y0, y1 in map(box, hanging)]))

    def rise(test):
        return [baselines[g["row"]] - g["y0"] for g in glyphs if test(g["char"]) and baselines[g["row"]] > g["y0"]]

    for test, target in (
        (lambda c: c.isupper(), CAP_HEIGHT),
        (lambda c: c.isdigit(), CAP_HEIGHT),
        (lambda c: c in "bdfhkl", 740),
        (lambda c: c.islower() and c not in "ijt", 500),
        (lambda c: True, CAP_HEIGHT),
    ):
        found = rise(test)
        if found:
            return target / float(np.median(found)), baselines
    tallest = max(g["y1"] - g["y0"] for g in glyphs)
    return CAP_HEIGHT / tallest, baselines


def clean_name(name):
    name = re.sub(r"[^\w \-]", "", str(name or ""), flags=re.UNICODE).strip()[:40]
    return name or "My lettering"


def build(data, items, name, spacing=0):
    sheet = read_sheet(data)
    letters = sheet["letters"]
    glyphs, seen = [], set()
    for item in items:
        char, indexes = item["char"], item["shapes"]
        if len(char) != 1 or char.isspace():
            raise UserError("Each letter needs exactly one character.")
        if char in seen:
            raise UserError(f"“{char}” is used twice. Each character can only appear once.")
        if not indexes or any(not isinstance(i, int) or not 0 <= i < len(letters) for i in indexes):
            raise UserError("The letters no longer match the photo. Add the photo again.")
        seen.add(char)
        chosen = [letters[i] for i in indexes]
        glyphs.append(
            dict(
                char=char,
                row=chosen[0]["row"],
                x0=min(p["x0"] for p in chosen),
                y0=min(p["y0"] for p in chosen),
                x1=max(p["x1"] for p in chosen),
                y1=max(p["y1"] for p in chosen),
                contours=[c for p in chosen for c in p["contours"]],
            )
        )
    if not glyphs:
        raise UserError("Choose at least one letter for the font.")

    scale, baselines = vertical_fit(glyphs)
    side = SIDE_BEARING + int(np.clip(spacing, -80, 200)) / 2

    empty = TTGlyphPen(None)
    for left, bottom, right, top, step in ((60, 0, 440, 700, 1), (110, 50, 390, 650, -1)):
        corners = [(left, bottom), (left, top), (right, top), (right, bottom)][::step]
        empty.moveTo(corners[0])
        for corner in corners[1:]:
            empty.lineTo(corner)
        empty.closePath()
    outlines = {".notdef": empty.glyph(), "space": TTGlyphPen(None).glyph()}
    widths = {".notdef": 500, "space": max(int(240 + 2 * (side - SIDE_BEARING)), 80)}
    cmap = {0x20: "space", 0xA0: "space"}
    for glyph in glyphs:
        baseline = baselines[glyph["row"]]

        def place(p):
            return (float((p[0] - glyph["x0"]) * scale + side), float((baseline - p[1]) * scale))

        pen = TTGlyphPen(None)
        curves = Cu2QuPen(pen, max_err=0.8)
        for start, segments in glyph["contours"]:
            curves.moveTo(place(start))
            for kind, *points in segments:
                (curves.lineTo if kind == "L" else curves.curveTo)(*[place(p) for p in points])
            curves.closePath()
        key = f"uni{ord(glyph['char']):04X}" if ord(glyph["char"]) <= 0xFFFF else f"u{ord(glyph['char']):X}"
        outlines[key] = pen.glyph()
        widths[key] = max(int(round((glyph["x1"] - glyph["x0"]) * scale + 2 * side)), 60)
        cmap[ord(glyph["char"])] = key
    # A capitals-only sheet should still type in lower case, and the reverse.
    for char in seen:
        other = char.swapcase()
        if len(other) == 1 and ord(other) not in cmap:
            cmap[ord(other)] = cmap[ord(char)]

    family = clean_name(name)
    font = FontBuilder(UNITS, isTTF=True)
    font.setupGlyphOrder(list(outlines))
    font.setupCharacterMap(cmap)
    font.setupGlyf(outlines)
    table = font.font["glyf"]
    font.setupHorizontalMetrics({n: (widths[n], getattr(table[n], "xMin", 0) or 0) for n in outlines})
    top, bottom = 800, -200
    for key in outlines:
        bounds = BoundsPen(font.font.getGlyphSet())
        font.font.getGlyphSet()[key].draw(bounds)
        if bounds.bounds:
            bottom, top = min(bottom, int(bounds.bounds[1]) - 1), max(top, int(bounds.bounds[3]) + 1)
    font.setupHorizontalHeader(ascent=top, descent=bottom)
    postscript = re.sub(r"[^A-Za-z0-9]", "", family) or "Glyphly"
    font.setupNameTable(
        dict(
            familyName=family,
            styleName="Regular",
            uniqueFontIdentifier=f"Glyphly: {family}",
            fullName=family,
            psName=f"{postscript}-Regular",
            version="Version 1.000",
        )
    )
    font.setupOS2(
        sTypoAscender=top, sTypoDescender=bottom, sTypoLineGap=0,
        usWinAscent=top, usWinDescent=-bottom, sCapHeight=CAP_HEIGHT, sxHeight=500, fsSelection=0x40,
    )
    font.setupPost()
    out = io.BytesIO()
    font.save(out)
    return dict(font=base64.b64encode(out.getvalue()).decode(), glyphs=len(glyphs))


def handle(request):
    data = base64.b64decode(request["image"])
    if request["op"] == "segment":
        return segment(data)
    return build(data, request["items"], request.get("name"), request.get("spacing", 0))


def serve():
    sys.stdin.reconfigure(encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    for line in sys.stdin:
        ident = None
        try:
            request = json.loads(line)
            ident = request["id"]
            reply = dict(id=ident, ok=True, result=handle(request))
        except UserError as error:
            reply = dict(id=ident, ok=False, user=True, error=str(error))
        except Exception as error:  # keep the worker alive, log the detail
            print(f"glyphly worker: {type(error).__name__}: {error}", file=sys.stderr, flush=True)
            reply = dict(id=ident, ok=False, user=False, error="internal")
        print(json.dumps(reply), flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--serve", action="store_true")
    parser.add_argument("--image")
    parser.add_argument("--characters")
    parser.add_argument("--output")
    parser.add_argument("--name", default="My lettering")
    args = parser.parse_args()
    if args.serve:
        return serve()
    if not (args.image and args.characters and args.output):
        parser.error("--image, --characters and --output are required without --serve")
    with open(args.image, "rb") as file:
        data = file.read()
    characters = [c for c in args.characters if not c.isspace()]
    found = len(read_sheet(data)["letters"])
    if found != len(characters):
        sys.exit(f"Found {found} letters but got {len(characters)} characters.")
    result = build(data, [dict(char=c, shapes=[i]) for i, c in enumerate(characters)], args.name)
    with open(args.output, "wb") as file:
        file.write(base64.b64decode(result["font"]))
    print(json.dumps(dict(glyphs=result["glyphs"], output=args.output)))


if __name__ == "__main__":
    main()
