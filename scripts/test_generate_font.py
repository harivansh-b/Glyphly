"""Run with:  npm test"""

import base64
import io
import json
import os
import unittest

import numpy as np
from fontTools.pens.areaPen import AreaPen
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageOps

import generate_font as worker
import letter_reader

ROOT = os.path.join(os.path.dirname(__file__), "..")


def png(image):
    out = io.BytesIO()
    image.save(out, "PNG")
    return out.getvalue()


def make(data, characters, **options):
    items = [dict(char=c, shapes=[i]) for i, c in enumerate(characters)]
    return TTFont(io.BytesIO(base64.b64decode(worker.build(data, items, "Test", **options)["font"])))


def ring_and_bar():
    """An O (ring) and an I (bar), both 200 px tall."""
    image = Image.new("L", (500, 300), 255)
    draw = ImageDraw.Draw(image)
    draw.ellipse((50, 50, 250, 250), fill=0)
    draw.ellipse((100, 100, 200, 200), fill=255)
    draw.rectangle((350, 50, 390, 250), fill=0)
    return image


class FontTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(os.path.join(ROOT, "public", "sample-sheet.webp"), "rb") as file:
            cls.sheet = file.read()
        with open(os.path.join(ROOT, "app", "sample.json"), encoding="utf-8") as file:
            cls.characters = json.load(file)["characters"]

    def area(self, font, char):
        glyphs = font.getGlyphSet()
        pen = AreaPen(glyphs)
        glyphs[font.getBestCmap()[ord(char)]].draw(pen)
        return abs(pen.value)

    def test_finds_every_letter_across_rows(self):
        shapes = worker.segment(self.sheet)["shapes"]
        self.assertEqual(len(shapes), len(self.characters))
        self.assertEqual(len({s["row"] for s in shapes}), 5)

    def test_letters_keep_their_holes(self):
        font = make(png(ring_and_bar()), "OI")
        solid = np.pi * 350**2  # a filled circle at cap height
        self.assertAlmostEqual(self.area(font, "O") / solid, 0.75, delta=0.03)

    def test_scale_and_baseline(self):
        font = make(png(ring_and_bar()), "OI")
        glyph = font["glyf"][font.getBestCmap()[ord("I")]]
        self.assertAlmostEqual(glyph.yMin, 0, delta=6)
        self.assertAlmostEqual(glyph.yMax, 700, delta=6)

    def test_light_ink_and_transparency(self):
        image = ring_and_bar()
        clear = Image.new("RGBA", image.size, (255, 255, 255, 0))
        clear.putalpha(ImageOps.invert(image))
        for data in (png(ImageOps.invert(image)), png(clear)):
            self.assertEqual(len(worker.segment(data)["shapes"]), 2)

    def test_space_case_fallback_and_spacing(self):
        font = make(self.sheet, self.characters)
        cmap = font.getBestCmap()
        self.assertEqual(cmap[ord("a")], cmap[ord("A")])
        self.assertIn(0x20, cmap)
        wide = make(self.sheet, self.characters, spacing=100)
        key = cmap[ord("A")]
        self.assertAlmostEqual(wide["hmtx"][key][0] - font["hmtx"][key][0], 100, delta=1)

    def test_joined_shapes_become_one_glyph(self):
        data = png(ring_and_bar())
        result = worker.build(data, [dict(char="K", shapes=[0, 1])], "Test")
        self.assertEqual(result["glyphs"], 1)

    def test_letters_are_read_from_the_sample_sheets(self):
        for name, expected in (
            ("sample", self.characters),
            ("nib", self.characters.replace("-", "")),
            ("chalk", self.characters.replace("-", "")),
        ):
            with open(os.path.join(ROOT, "public", f"{name}-sheet.webp"), "rb") as file:
                shapes = worker.segment(file.read())["shapes"]
            self.assertEqual("".join(s["char"] for s in shapes), expected, name)

    def test_reader_never_repeats_a_character(self):
        scores = letter_reader.score([np.ones((32, 32), np.float32)] * 40, np.ones((40, 2)))
        self.assertEqual(len(set(letter_reader.decode(scores))), 40)

    def test_order_settles_lookalikes(self):
        at = letter_reader.CHARS.index
        scores = np.full((4, len(letter_reader.CHARS)), -12.0, np.float32)
        for index, char in enumerate("NOPQ"):
            scores[index, at(char)] = -0.2
        scores[1, at("O")], scores[1, at("0")] = -1.5, -0.3  # looks more like a zero
        self.assertEqual("".join(letter_reader.CHARS[i] for i in letter_reader.decode(scores)), "NOPQ")

    def test_problems_are_explained(self):
        blank = png(Image.new("L", (300, 200), 255))
        with self.assertRaises(worker.UserError):
            worker.segment(blank)
        with self.assertRaises(worker.UserError):
            worker.segment(b"not an image")
        for items in ([], [dict(char="A", shapes=[99])], [dict(char="A", shapes=[0]), dict(char="A", shapes=[1])]):
            with self.assertRaises(worker.UserError):
                worker.build(self.sheet, items, "Test")


if __name__ == "__main__":
    unittest.main()
