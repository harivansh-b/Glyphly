"""Draws the three sample sheets and runs each through Glyphly to make its font.

Run from the project root:  python scripts/make_sample.py
Writes a .webp sheet and a .ttf font per sample to public/, and app/sample.json.
"""

import base64
import io
import json
import math
import os
import sys

import cv2
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from generate_font import build, segment  # noqa: E402

MARKER = ["ABCDEFGH", "IJKLMNOP", "QRSTUVW", "XYZ&!?.,-", "0123456789"]
SHORT = ["ABCDEFGH", "IJKLMNOP", "QRSTUVW", "XYZ&!?.,", "0123456789"]
rng = np.random.default_rng(7)


def arc(cx, cy, rx, ry, a0, a1):
    return [
        (cx + rx * math.cos(math.radians(a)), cy + ry * math.sin(math.radians(a)))
        for a in np.linspace(a0, a1, 40)
    ]


# Strokes in a box 1 unit tall (y down). Angles: 0 right, 90 down, 180 left, 270 up.
L = {
    "A": (0.86, [[(0.02, 1), (0.42, 0), (0.84, 1)], [(0.2, 0.68), (0.66, 0.68)]]),
    "B": (0.66, [[(0, 0), (0, 1)], [(0, 0), (0.28, 0)] + arc(0.28, 0.23, 0.27, 0.23, -90, 90) + [(0, 0.46)], [(0.28, 0.46)] + arc(0.32, 0.73, 0.32, 0.27, -90, 90) + [(0, 1)]]),
    "C": (0.8, [arc(0.46, 0.5, 0.46, 0.5, -48, -312)]),
    "D": (0.76, [[(0, 0), (0, 1)], [(0, 0), (0.24, 0)] + arc(0.26, 0.5, 0.48, 0.5, -90, 90) + [(0, 1)]]),
    "E": (0.6, [[(0.58, 0), (0, 0), (0, 1), (0.6, 1)], [(0, 0.48), (0.48, 0.48)]]),
    "F": (0.58, [[(0.58, 0), (0, 0), (0, 1)], [(0, 0.5), (0.46, 0.5)]]),
    "G": (0.86, [arc(0.46, 0.5, 0.46, 0.5, -48, -360) + [(0.92, 0.54), (0.54, 0.54)]]),
    "H": (0.72, [[(0, 0), (0, 1)], [(0.72, 0), (0.72, 1)], [(0, 0.5), (0.72, 0.5)]]),
    "I": (0.02, [[(0, 0), (0, 1)]]),
    "J": (0.54, [[(0.54, 0), (0.54, 0.7)] + arc(0.27, 0.72, 0.27, 0.28, 0, 165)]),
    "K": (0.68, [[(0, 0), (0, 1)], [(0.64, 0), (0.02, 0.58)], [(0.24, 0.42), (0.7, 1)]]),
    "L": (0.56, [[(0, 0), (0, 1), (0.56, 1)]]),
    "M": (0.94, [[(0, 1), (0.06, 0), (0.47, 0.72), (0.88, 0), (0.94, 1)]]),
    "N": (0.74, [[(0, 1), (0, 0), (0.74, 1), (0.74, 0)]]),
    "O": (0.94, [arc(0.47, 0.5, 0.47, 0.5, -95, 268)]),
    "P": (0.64, [[(0, 1), (0, 0), (0.3, 0)] + arc(0.32, 0.29, 0.32, 0.29, -90, 90) + [(0, 0.58)]]),
    "Q": (0.94, [arc(0.47, 0.5, 0.47, 0.5, -95, 268), [(0.58, 0.68), (0.96, 1.08)]]),
    "R": (0.68, [[(0, 1), (0, 0), (0.3, 0)] + arc(0.32, 0.27, 0.31, 0.27, -90, 90) + [(0, 0.54)], [(0.3, 0.54), (0.68, 1)]]),
    "S": (0.64, [arc(0.32, 0.25, 0.29, 0.25, -25, -230) + arc(0.32, 0.74, 0.32, 0.26, -50, 155)]),
    "T": (0.76, [[(0, 0), (0.76, 0)], [(0.38, 0), (0.38, 1)]]),
    "U": (0.72, [[(0, 0), (0, 0.62)] + arc(0.36, 0.64, 0.36, 0.36, 180, 0) + [(0.72, 0)]]),
    "V": (0.82, [[(0, 0), (0.41, 1), (0.82, 0)]]),
    "W": (1.16, [[(0, 0), (0.3, 1), (0.58, 0.2), (0.86, 1), (1.16, 0)]]),
    "X": (0.74, [[(0, 0), (0.74, 1)], [(0.72, 0), (0.02, 1)]]),
    "Y": (0.76, [[(0, 0), (0.38, 0.5), (0.76, 0)], [(0.38, 0.5), (0.38, 1)]]),
    "Z": (0.7, [[(0.02, 0), (0.68, 0), (0, 1), (0.7, 1)]]),
    "&": (0.84, [[(0.84, 1), (0.2, 0.34)] + arc(0.38, 0.2, 0.21, 0.2, 150, 390) + [(0.12, 0.6)] + arc(0.3, 0.75, 0.29, 0.25, 215, 60) + [(0.62, 0.86), (0.8, 0.56)]]),
    "0": (0.68, [arc(0.34, 0.5, 0.34, 0.5, -95, 268)]),
    "1": (0.3, [[(0, 0.2), (0.28, 0), (0.28, 1)]]),
    "2": (0.62, [arc(0.3, 0.29, 0.3, 0.29, -165, 35) + [(0, 1), (0.62, 1)]]),
    "3": (0.6, [arc(0.28, 0.24, 0.27, 0.24, -155, 80) + arc(0.28, 0.73, 0.32, 0.27, -82, 155)]),
    "4": (0.72, [[(0.52, 1), (0.52, 0), (0, 0.7), (0.72, 0.7)]]),
    "5": (0.62, [[(0.56, 0), (0.08, 0), (0.05, 0.45)] + arc(0.29, 0.68, 0.33, 0.32, -125, 150)]),
    "6": (0.66, [[(0.5, 0), (0.1, 0.5)] + arc(0.33, 0.69, 0.33, 0.31, 195, 550)]),
    "7": (0.62, [[(0, 0), (0.62, 0), (0.2, 1)]]),
    "8": (0.64, [arc(0.32, 0.24, 0.26, 0.24, 90, 450), arc(0.32, 0.74, 0.32, 0.26, -90, 270)]),
    "9": (0.66, [[(0.18, 1), (0.58, 0.48)] + arc(0.33, 0.31, 0.33, 0.31, 30, 385)]),
    "!": (0.02, [[(0, 0), (0, 0.62)], [(0, 0.97), (0.005, 0.98)]]),
    "?": (0.56, [arc(0.27, 0.27, 0.27, 0.27, -165, 75) + [(0.28, 0.66)], [(0.28, 0.97), (0.285, 0.98)]]),
    ".": (0.02, [[(0, 0.96), (0.005, 0.97)]]),
    ",": (0.1, [[(0.1, 0.94), (0.03, 1.16)]]),
    "-": (0.38, [[(0, 0.54), (0.38, 0.54)]]),
}


def draw(sheet, char, x, y, size, tool):
    for stroke in L[char][1]:
        pts = np.array(stroke, float)
        lengths = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(pts, axis=0).T))])
        at = np.linspace(0, lengths[-1], max(int(lengths[-1] * 400), 2))
        px, py = np.interp(at, lengths, pts[:, 0]), np.interp(at, lengths, pts[:, 1])
        wobble = [rng.uniform(0, 6.3) for _ in range(3)]
        for i, (u, v) in enumerate(zip(px, py)):
            u += 0.008 * math.sin(at[i] * 5 + wobble[0]) + tool["slant"] * (1 - v)
            v += 0.008 * math.sin(at[i] * 4 + wobble[1])
            width = tool["width"] + 0.007 * math.sin(at[i] * 3.2 + wobble[2])
            centre = (int((x + u * size) * 8), int((y + v * size) * 8))
            axes = (int(width * size * 8), int(width * tool["flat"] * size * 8))
            cv2.ellipse(sheet, centre, axes, -38, 0, 360, 255, -1, cv2.LINE_AA, 3)


def make(name, rows, tool, paper_colour, ink_colour, streaks):
    width, height, size, margin = 1600, 1480, 152, 130
    ink = np.zeros((height, width), np.uint8)
    y = 105
    for row in rows:
        used = (sum(L[c][0] for c in row) + tool["slant"]) * size
        gap = (width - 2 * margin - used) / (len(row) - 1)
        x = margin
        for char in row:
            draw(ink, char, x, y + rng.uniform(-3, 3), size, tool)
            x += L[char][0] * size + gap
        y += 272

    grain = cv2.GaussianBlur(rng.normal(0, 1, (height, width)).astype(np.float32), (0, 0), 1.1)
    fibre = cv2.GaussianBlur(rng.normal(0, 1, (height, width)).astype(np.float32), (0, 0), 14, None, 3)
    yy, xx = np.mgrid[0:height, 0:width]
    light = 1.0 - 0.13 * (xx / width) - 0.09 * (yy / height)
    paper = (light + grain * 0.02 + fibre * 0.12)[..., None] * np.array(paper_colour)
    streak = 0.93 + 0.05 * np.clip(fibre * 9, -1, 1) + grain * streaks
    alpha = (ink.astype(np.float32) / 255 * np.clip(streak, 0, 1))[..., None]
    photo = paper * (1 - alpha) + np.array(ink_colour) * alpha
    image = Image.fromarray(np.clip(photo, 0, 255).astype(np.uint8))
    out = io.BytesIO()
    image.save(out, "WEBP", quality=80, method=6)
    data = out.getvalue()

    characters = "".join(rows)
    found = segment(data)
    if len(found["shapes"]) != len(characters):
        sys.exit(f"{name} is broken: found {len(found['shapes'])} of {len(characters)}")
    font = build(data, [dict(char=c, shapes=[i]) for i, c in enumerate(characters)], f"Glyphly {name}")
    slug = name.lower()
    with open(f"public/{slug}-sheet.webp", "wb") as file:
        file.write(data)
    with open(f"public/{slug}.ttf", "wb") as file:
        file.write(base64.b64decode(font["font"]))
    print(name, len(data), len(font["font"]) * 3 // 4)
    return characters, found


def main():
    marker = dict(width=0.092, flat=1, slant=0)
    characters, found = make("Sample", MARKER, marker, [252, 251, 249], [24, 20, 22], 0.03)
    with open("app/sample.json", "w", encoding="utf-8") as file:
        json.dump(dict(characters=characters, width=found["width"], height=found["height"], shapes=found["shapes"]), file)
    make("Chalk", SHORT, dict(width=0.05, flat=0.85, slant=0.14), [46, 66, 58], [240, 240, 232], 0.11)
    make("Nib", SHORT, dict(width=0.108, flat=0.2, slant=0), [250, 248, 244], [28, 34, 92], 0.02)


if __name__ == "__main__":
    main()
