import argparse
import json
import os
import cv2
import numpy as np
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

parser = argparse.ArgumentParser()
parser.add_argument("--image", required=True)
parser.add_argument("--characters", required=True)
parser.add_argument("--output", required=True)
args = parser.parse_args()

image = cv2.imread(args.image, cv2.IMREAD_GRAYSCALE)
if image is None:
    raise ValueError("Could not read the uploaded image")

_, mask = cv2.threshold(image, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((2, 2), np.uint8))
columns = np.sum(mask > 0, axis=0)
segments = []
start = None
for index, value in enumerate(columns):
    if value > 0 and start is None:
        start = index
    if start is not None and (value == 0 or index == len(columns) - 1):
        end = index if value == 0 else index + 1
        if end - start > 2:
            segments.append((start, end))
        start = None

if len(segments) < len(args.characters):
    raise ValueError(
        f"Found {len(segments)} glyphs but received {len(args.characters)} characters. Use one clearly separated row of characters."
    )

segments = segments[: len(args.characters)]
units = 1000
glyph_order = [".notdef"]
glyphs = {}
metrics = {".notdef": (600, 0)}
notdef = TTGlyphPen(None)
notdef.moveTo((100, 0))
notdef.lineTo((500, 0))
notdef.lineTo((500, 700))
notdef.lineTo((100, 700))
notdef.closePath()
glyphs[".notdef"] = notdef.glyph()

for character, (left, right) in zip(args.characters, segments):
    crop = mask[:, left:right]
    contours, hierarchy = cv2.findContours(
        crop, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE
    )
    pen = TTGlyphPen(None)
    height, width = crop.shape
    scale = 720 / max(height, 1)
    for contour in contours:
        points = contour.reshape(-1, 2)
        if len(points) < 3:
            continue
        points = [(int(x * scale + 100), int((height - y) * scale)) for x, y in points]
        pen.moveTo(points[0])
        for point in points[1:]:
            pen.lineTo(point)
        pen.closePath()
    name = f"uni{ord(character):04X}"
    glyph_order.append(name)
    glyphs[name] = pen.glyph()
    metrics[name] = (max(int(width * scale + 120), 260), 0)

fb = FontBuilder(units, isTTF=True)
fb.setupGlyphOrder(glyph_order)
fb.setupCharacterMap(
    {ord(character): f"uni{ord(character):04X}" for character in args.characters}
)
fb.setupGlyf(glyphs)
fb.setupHorizontalMetrics(metrics)
fb.setupHorizontalHeader(ascent=800, descent=-200)
fb.setupNameTable(
    {
        "familyName": "Glyphly Recreation",
        "styleName": "Regular",
        "uniqueFontIdentifier": "Glyphly Recreation Regular",
        "fullName": "Glyphly Recreation Regular",
        "psName": "Glyphly-Recreation-Regular",
        "version": "Version 0.1",
    }
)
fb.setupOS2(sTypoAscender=800, sTypoDescender=-200, usWinAscent=800, usWinDescent=200)
fb.setupPost()
fb.save(args.output)
print(
    json.dumps(
        {
            "characters": len(args.characters),
            "segments": len(segments),
            "output": os.path.basename(args.output),
        }
    )
)
