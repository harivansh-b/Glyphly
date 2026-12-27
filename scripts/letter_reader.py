"""Reads which character each letter on a sheet is. Runs here, on NumPy alone: no key, no network.

A small convolutional network (letter_reader.npz, trained by train_reader.py) scores every shape.
Lookalikes such as O and 0 or c and C are then settled by the rest of the sheet: people write alphabets in
order, and draw each character once.
"""

import os
import string

import cv2
import numpy as np

CHARS = string.ascii_uppercase + string.ascii_lowercase + string.digits + "&!?.,-'()+=/:;@#$%*"
SIDE = 32
INNER = 26
# How much a natural next letter (B after A) counts against what the shape looks like.
IN_ORDER = 5.0
WEIGHTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "letter_reader.npz")

_net = None


def normalise(mask):
    """Centre a letter in a square without changing its proportions."""
    height, width = mask.shape
    scale = INNER / max(height, width)
    size = (max(1, round(width * scale)), max(1, round(height * scale)))
    small = cv2.resize(mask.astype(np.float32), size, interpolation=cv2.INTER_AREA if scale < 1 else cv2.INTER_LINEAR)
    out = np.zeros((SIDE, SIDE), np.float32)
    top, left = (SIDE - size[1]) // 2, (SIDE - size[0]) // 2
    out[top : top + size[1], left : left + size[0]] = small
    return out


def placement(letters):
    """Height and drop below the line, relative to a capital. Tells c from C and a comma from an apostrophe."""
    heights = np.array([letter["y1"] - letter["y0"] for letter in letters], float)
    tall = float(np.percentile(heights, 85))
    lines = {}
    for row in {letter["row"] for letter in letters}:
        ends = [(letter["y1"], letter["y1"] - letter["y0"]) for letter in letters if letter["row"] == row]
        lines[row] = float(np.median([end for end, height in ends if height > tall * 0.45] or [end for end, _ in ends]))
    return np.array(
        [(height / tall, (letter["y1"] - lines[letter["row"]]) / tall) for letter, height in zip(letters, heights)],
        np.float32,
    )


def convolve(x, weight, bias):
    x = np.pad(x, ((0, 0), (0, 0), (1, 1), (1, 1)))
    windows = np.lib.stride_tricks.sliding_window_view(x, (3, 3), axis=(2, 3))
    out = np.tensordot(windows, weight, axes=([1, 4, 5], [1, 2, 3])).transpose(0, 3, 1, 2)
    return np.maximum(out + bias[None, :, None, None], 0)


def score(images, places):
    """Log probability of every character for every image."""
    global _net
    if _net is None:
        with np.load(WEIGHTS) as file:
            _net = {key: file[key].astype(np.float32) for key in file.files}
    x = np.asarray(images, np.float32)[:, None]
    for layer in range(3):
        x = convolve(x, _net[f"conv{layer}.weight"], _net[f"conv{layer}.bias"])
        n, c, h, w = x.shape
        x = x.reshape(n, c, h // 2, 2, w // 2, 2).max(axis=(3, 5))
    x = np.concatenate([x.reshape(len(x), -1), np.asarray(places, np.float32)], axis=1)
    x = np.maximum(x @ _net["hidden.weight"].T + _net["hidden.bias"], 0)
    x = x @ _net["out.weight"].T + _net["out.bias"]
    x -= x.max(axis=1, keepdims=True)
    return x - np.log(np.exp(x).sum(axis=1, keepdims=True))


def order_bonus():
    """How much each character suggests the next one: AB, ab, 12, 90, and Aa Bb Cc sheets."""
    at = {char: index for index, char in enumerate(CHARS)}
    bonus = np.zeros((len(CHARS), len(CHARS)), np.float32)
    for run in (string.ascii_uppercase, string.ascii_lowercase, string.digits + "0"):
        for a, b in zip(run, run[1:]):
            bonus[at[a], at[b]] = IN_ORDER
    for upper, following in zip(string.ascii_uppercase, string.ascii_uppercase[1:] + " "):
        bonus[at[upper], at[upper.lower()]] = IN_ORDER * 0.6
        if following != " ":
            bonus[at[upper.lower()], at[following]] = IN_ORDER * 0.6
    return bonus


BONUS = order_bonus()


def best_path(scores):
    """The most likely line of characters, weighing each shape against its neighbours (Viterbi)."""
    total, back = scores[0], []
    for row in scores[1:]:
        step = total[:, None] + BONUS
        back.append(step.argmax(axis=0))
        total = step.max(axis=0) + row
    path = [int(total.argmax())]
    for pointers in reversed(back):
        path.append(int(pointers[path[-1]]))
    return path[::-1]


def decode(scores):
    """Pick one character per shape, using each character once."""
    scores = np.maximum(scores, -14.0)
    path = best_path(scores)
    for _ in range(300):
        seen, clash = {}, None
        for at, char in enumerate(path):
            if char in seen:
                clash = (seen[char], at)
                break
            seen[char] = at
        if not clash:
            break

        def support(at):
            before = BONUS[path[at - 1], path[at]] if at else 0
            after = BONUS[path[at], path[at + 1]] if at + 1 < len(path) else 0
            return scores[at, path[at]] + before + after

        loser = min(clash, key=support)
        scores[loser, path[loser]] = -60.0
        path = best_path(scores)

    # A sheet that is mostly unreadable can still clash here. Later repeats take their best unused character.
    free = np.ones(len(CHARS), bool)
    repeats = []
    for at, char in enumerate(path):
        if free[char]:
            free[char] = False
        else:
            repeats.append(at)
    for at in repeats:
        if free.any():
            path[at] = int(np.where(free, scores[at], -np.inf).argmax())
            free[path[at]] = False
    return path


def read(letters, masks):
    """Return (characters, sure): one character per letter, and whether each is safe to trust."""
    raw = score([normalise(mask) for mask in masks], placement(letters))
    path = decode(raw)
    sure = []
    for at, char in enumerate(path):
        before = BONUS[path[at - 1], char] if at else 0
        after = BONUS[char, path[at + 1]] if at + 1 < len(path) else 0
        sure.append(bool(raw[at, char] > (-3.0 if max(before, after) else -0.3)))
    return [CHARS[char] for char in path], sure
