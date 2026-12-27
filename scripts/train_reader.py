"""Trains letter_reader.npz from the fonts installed on this computer. Only needed to change the reader.

    pip install torch scikit-image
    python scripts/train_reader.py [steps]

Families in HELD_OUT are never trained on, so the accuracy it prints is for lettering it has not seen.
"""

import glob
import os
import sys
import tempfile

import cv2
import numpy as np
import torch
from fontTools.ttLib import TTCollection, TTFont
from PIL import Image, ImageDraw, ImageFont
from skimage.morphology import skeletonize
from torch import nn
from torch.nn import functional as F

from letter_reader import CHARS, WEIGHTS, normalise

HELD_OUT = {
    "Ink Free", "Segoe Print", "Bradley Hand ITC", "MV Boli", "Kristen ITC", "Tempus Sans ITC",
    "Trebuchet MS", "Georgia", "Rockwell",
}
# Scripts and novelty faces whose letters even people misread.
UNREADABLE = (
    "Palace", "Kunstler", "Vivaldi", "Edwardian", "Blackadder", "Old English", "Parchment", "Phosphor",
    "Segoe UI Emoji", "French Script", "Vladimir", "Ravie", "Jokerman", "Snap", "Magneto", "Script MT",
    "Brush Script", "Rage", "Harlow", "Gigi", "Pristina", "Freestyle", "Imprint", "Colonna", "Stencil",
    "Microsoft Himalaya", "Bauhaus", "Matura", "Mistral", "Curlz", "Harrington", "Wide Latin", "Broadway",
)
CAPS_ONLY = ("Castellar", "Copperplate", "Engravers", "Felix", "Algerian", "Showcard", "Goudy Stout", "Perpetua Titling")
FOLDERS = [
    os.path.expandvars(r"%WINDIR%\Fonts"),
    os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\Windows\Fonts"),
    "/usr/share/fonts",
    "/Library/Fonts",
    os.path.expanduser("~/.fonts"),
]

torch.set_num_threads(5)
torch.manual_seed(1)
rng = np.random.default_rng(1)


def installed():
    for folder in FOLDERS:
        for path in glob.glob(os.path.join(folder, "**", "*.[to]t[fc]"), recursive=True):
            try:
                font = TTCollection(path).fonts[0] if path.lower().endswith("ttc") else TTFont(path)
                cmap = font.getBestCmap() or {}
                name = font["name"].getBestFamilyName() or ""
            except Exception:
                continue
            if all(ord(char) in cmap for char in "Aag09&?") and not name.startswith(UNREADABLE):
                yield name, path, cmap


def square(pixels):
    ys, xs = np.flatnonzero(pixels.any(1)), np.flatnonzero(pixels.any(0))
    return normalise(pixels[ys[0] : ys[-1] + 1, xs[0] : xs[-1] + 1])


def draw(name, path, cmap):
    """Every character as (index, square image, relative height, relative drop)."""
    font = ImageFont.truetype(path, 96)
    cap = max(-font.getbbox("H", anchor="ls")[1], 1)
    for index, char in enumerate(CHARS):
        if ord(char) not in cmap or (char.islower() and name.startswith(CAPS_ONLY)):
            continue
        canvas = Image.new("L", (320, 260))
        ImageDraw.Draw(canvas).text((90, 160), char, font=font, fill=255, anchor="ls")
        pixels = np.asarray(canvas) > 127
        ys = np.flatnonzero(pixels.any(1))
        if not len(ys):
            continue
        height, drop = (ys[-1] + 1 - ys[0]) / cap, (ys[-1] + 1 - 160) / cap
        yield index, square(pixels), height, drop
        # The same letter as one even pen stroke, which is closer to handwriting than type is.
        width = int(rng.integers(5, 17))
        pen = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (width, width))
        yield index, square(cv2.dilate(skeletonize(pixels).astype(np.uint8), pen)), height, drop


class Net(nn.Module):
    def __init__(self):
        super().__init__()
        self.conv0 = nn.Conv2d(1, 24, 3, padding=1)
        self.conv1 = nn.Conv2d(24, 48, 3, padding=1)
        self.conv2 = nn.Conv2d(48, 80, 3, padding=1)
        self.hidden = nn.Linear(80 * 16 + 2, 192)
        self.out = nn.Linear(192, len(CHARS))

    def forward(self, x, place):
        for conv in (self.conv0, self.conv1, self.conv2):
            x = F.max_pool2d(F.relu(conv(x)), 2)
        x = torch.cat([F.dropout(x.flatten(1), 0.25, self.training), place], 1)
        return self.out(F.dropout(F.relu(self.hidden(x)), 0.25, self.training))


def disturb(x, place):
    """Lean, stretch, wobble and thicken, the way a hand would."""
    n = len(x)
    turn, lean = torch.randn(n) * 0.11, torch.randn(n) * 0.16
    wide, high = 1 + torch.randn(n) * 0.13, 1 + torch.randn(n) * 0.07
    theta = torch.zeros(n, 2, 3)
    theta[:, 0, 0], theta[:, 0, 1] = wide * turn.cos(), lean - turn.sin()
    theta[:, 1, 0], theta[:, 1, 1] = turn.sin(), high * turn.cos()
    theta[:, :, 2] = torch.randn(n, 2) * 0.04
    grid = F.affine_grid(theta, x.shape, align_corners=False)
    wobble = F.interpolate(torch.randn(n, 2, 5, 5) * 0.055, size=x.shape[2:], mode="bicubic", align_corners=False)
    x = F.grid_sample(x, grid + wobble.permute(0, 2, 3, 1), align_corners=False)
    thick = (torch.rand(n) < 0.2)[:, None, None, None]
    x = torch.where(thick, F.max_pool2d(x, 3, 1, 1), x)
    return x, place * (1 + torch.randn(n, 1) * 0.08) + torch.randn(n, 2) * 0.05


def lettering():
    """Every drawn letter, split by whether its family is held out. Drawing takes minutes, so it is kept."""
    kept = os.path.join(tempfile.gettempdir(), "glyphly-lettering.npz")
    if os.path.exists(kept):
        with np.load(kept) as file:
            return {held: tuple(file[f"{held}{part}"] for part in range(3)) for held in (False, True)}
    rows = {False: [], True: []}
    for name, path, cmap in installed():
        try:
            rows[name in HELD_OUT] += list(draw(name, path, cmap))
        except OSError:  # a few system fonts hold no outlines Pillow can draw
            print("skipped", name)
    data = {}
    for held, found in rows.items():
        labels, images, heights, drops = zip(*found)
        data[held] = np.stack(images)[:, None], np.stack([heights, drops], 1).astype(np.float32), np.array(labels)
        print("held out:" if held else "training:", len(labels), "shapes", flush=True)
    np.savez_compressed(kept, **{f"{held}{part}": array for held, arrays in data.items() for part, array in enumerate(arrays)})
    return data


def main():
    steps = int(sys.argv[1]) if len(sys.argv) > 1 else 3000
    data = {held: tuple(map(torch.tensor, arrays)) for held, arrays in lettering().items()}
    x, place, y = data[False]
    net = Net()
    optimiser = torch.optim.AdamW(net.parameters(), weight_decay=1e-3)
    for step in range(1, steps + 1):
        for group in optimiser.param_groups:
            group["lr"] = 2.5e-3 * (1 - step / steps) + 2e-5
        pick = torch.randint(len(y), (256,))
        loss = F.cross_entropy(net(*disturb(x[pick], place[pick])), y[pick], label_smoothing=0.05)
        optimiser.zero_grad()
        loss.backward()
        optimiser.step()
        if step % 250 == 0:
            print(step, round(loss.item(), 3), flush=True)

    net.eval()
    with torch.no_grad():
        right = (net(*data[True][:2]).argmax(1) == data[True][2]).float().mean()
    print(f"unseen lettering, one shape at a time: {right:.1%} after {steps} steps")
    np.savez_compressed(WEIGHTS, **{key: value.numpy().astype(np.float16) for key, value in net.state_dict().items()})


if __name__ == "__main__":
    main()
