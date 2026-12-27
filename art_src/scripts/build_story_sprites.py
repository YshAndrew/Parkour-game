#!/usr/bin/env python3
"""Build story/expansion pixel-art sprites via agent-sprite-forge codeart2d PixelSpec.

Pipeline:
1. Author poses on exact character grids (shared Dusk Moss Ruins palette).
2. Render + strict-QC with codeart2d/scripts/render_pixelspec.py.
3. Independently verify frames with codeart2d/scripts/pixel_qa.py.
4. Pack canonical horizontal sprite strips into public/assets/art/.
"""
from __future__ import annotations

import json
import math
import subprocess
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SKILLS = Path.home() / ".workbuddy" / "skills"
RENDERER = SKILLS / "codeart2d" / "scripts" / "render_pixelspec.py"
PIXEL_QA = SKILLS / "codeart2d" / "scripts" / "pixel_qa.py"
SPEC_DIR = ROOT / "art_src" / "forge-specs"
OUT_DIR = ROOT / "art_src" / "forge-out"
DEST = ROOT / "public" / "assets" / "art"
VERIFY = ROOT / "art_src" / "verify"

PALETTE = {
    "k": "#16212a",  # ink outline
    "K": "#2a3942",  # deep slate
    "s": "#5c6b6d",  # mid stone
    "S": "#87968f",  # light stone
    "m": "#6c9c63",  # moss
    "M": "#9fd089",  # bright moss
    "c": "#355e63",  # patina copper dark
    "C": "#4e8d87",  # patina copper bright
    "o": "#b88335",  # brass dark
    "O": "#f0be62",  # brass warm
    "y": "#ffe6a3",  # pale gold
    "w": "#eef2f5",  # porcelain white
    "W": "#c9d4d8",  # porcelain shade
    "i": "#5d639c",  # indigo cloak
    "I": "#3f4475",  # indigo dark
    "r": "#e8874f",  # scarf orange
    "R": "#f5b942",  # scarf gold
    "e": "#8fe6cc",  # echo cyan
    "E": "#3f8f88",  # echo cyan deep
    "b": "#6e4a33",  # leather/wood brown
    "d": "#b8453e",  # wax / rust red
    "D": "#ff8c42",  # ember orange
    "u": "#9ec7d6",  # ice light
    "U": "#5e8ea6",  # ice mid
    "f": "#6b7f96",  # frost shell
    "F": "#46586b",  # frost shell dark
}


class Grid:
    def __init__(self, w: int = 28, h: int = 28, fill: str = "."):
        self.w, self.h = w, h
        self.g = [[fill for _ in range(w)] for _ in range(h)]

    def px(self, x: int, y: int, ch: str):
        if 0 <= x < self.w and 0 <= y < self.h:
            self.g[int(y)][int(x)] = ch

    def rect(self, x: int, y: int, w: int, h: int, ch: str):
        for yy in range(y, y + h):
            for xx in range(x, x + w):
                self.px(xx, yy, ch)

    def ellipse(self, cx: float, cy: float, rx: float, ry: float, ch: str):
        for y in range(int(cy - ry - 1), int(cy + ry + 2)):
            for x in range(int(cx - rx - 1), int(cx + rx + 2)):
                if ((x - cx) / max(rx, 0.01)) ** 2 + ((y - cy) / max(ry, 0.01)) ** 2 <= 1.0:
                    self.px(x, y, ch)

    def ring(self, cx: float, cy: float, r_out: float, r_in: float, ch: str):
        for y in range(int(cy - r_out - 1), int(cy + r_out + 2)):
            for x in range(int(cx - r_out - 1), int(cx + r_out + 2)):
                d = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5
                if r_in <= d <= r_out:
                    self.px(x, y, ch)

    def line(self, x0: int, y0: int, x1: int, y1: int, ch: str, thick: int = 1):
        steps = max(abs(x1 - x0), abs(y1 - y0), 1)
        for i in range(steps + 1):
            t = i / steps
            x = round(x0 + (x1 - x0) * t)
            y = round(y0 + (y1 - y0) * t)
            for dy in range(thick):
                for dx in range(thick):
                    self.px(x + dx, y + dy, ch)

    def rows(self) -> list[str]:
        return ["".join(r) for r in self.g]


def icon_poses() -> dict[str, list[str]]:
    poses = {}

    # pale mask (Sui)
    g = Grid()
    g.ellipse(14, 13, 8, 9, "w")
    g.ellipse(14, 16, 7, 6, "W")
    g.ellipse(14, 11, 7, 6, "w")
    g.rect(7, 11, 4, 3, "k")
    g.rect(17, 11, 4, 3, "k")
    g.px(8, 11, "W"); g.px(18, 11, "W")
    g.rect(11, 18, 6, 1, "W")
    g.rect(10, 19, 1, 2, "W"); g.px(13, 19, "W"); g.px(16, 19, "W"); g.rect(17, 19, 1, 2, "W")
    g.rect(4, 22, 20, 5, "i")
    g.rect(5, 23, 18, 3, "r")
    g.rect(8, 23, 12, 1, "R")
    g.rect(16, 25, 6, 3, "r")
    poses["pale-mask"] = g.rows()

    # cracked mask (Changgeng)
    g = Grid()
    g.ellipse(14, 13, 9, 10, "s")
    g.ellipse(14, 12, 8, 8, "S")
    g.rect(6, 11, 5, 4, "k"); g.rect(17, 11, 5, 4, "k")
    g.line(10, 2, 12, 7, "k"); g.line(12, 7, 10, 11, "k"); g.line(12, 7, 15, 9, "k")
    g.line(22, 8, 19, 14, "k"); g.line(19, 14, 21, 18, "k")
    g.line(9, 20, 18, 20, "K")
    g.rect(3, 23, 22, 5, "K")
    g.rect(6, 23, 16, 3, "c")
    g.rect(12, 22, 4, 4, "o")
    poses["cracked-mask"] = g.rows()

    # Li lamp-goggles
    g = Grid()
    g.ellipse(14, 13, 8, 9, "b")
    g.rect(5, 7, 18, 4, "o")
    g.ellipse(10, 11, 4, 4, "O"); g.ellipse(18, 11, 4, 4, "O")
    g.ellipse(10, 11, 2, 2, "e"); g.ellipse(18, 11, 2, 2, "e")
    g.rect(5, 15, 2, 4, "w"); g.rect(21, 15, 2, 4, "w")
    g.line(9, 20, 18, 20, "k")
    g.rect(4, 22, 20, 5, "C")
    g.rect(8, 23, 12, 2, "O")
    g.rect(23, 16, 3, 10, "s"); g.rect(22, 14, 5, 3, "S")
    poses["lamp-goggles"] = g.rows()

    # Shikan iron bucket
    g = Grid()
    g.rect(5, 4, 18, 19, "F")
    g.rect(6, 4, 16, 18, "s")
    g.rect(6, 4, 16, 3, "S")
    g.rect(4, 6, 20, 2, "K")
    g.rect(8, 11, 12, 3, "k")
    g.rect(9, 12, 10, 1, "D")
    for yy in (8, 17, 20):
        g.px(8, yy, "o"); g.px(19, yy, "o")
    g.rect(3, 23, 22, 5, "F")
    g.rect(6, 23, 16, 3, "b")
    poses["iron-bucket"] = g.rows()

    # tinder knot in scarf
    g = Grid()
    g.line(3, 4, 18, 24, "r", 5)
    g.line(4, 4, 19, 23, "R", 2)
    g.line(24, 5, 11, 23, "r", 5)
    g.line(24, 5, 11, 22, "R", 2)
    g.ellipse(14, 16, 6, 5, "d")
    g.ellipse(14, 16, 4, 4, "D")
    g.ellipse(14, 15, 2, 3, "y")
    g.px(10, 8, "D"); g.px(18, 7, "O"); g.px(20, 12, "y"); g.px(8, 13, "O")
    poses["tinder-knot"] = g.rows()

    # whistle & wrapping note
    g = Grid()
    g.rect(3, 3, 17, 20, "y")
    g.rect(3, 3, 17, 2, "w")
    for yy in (7, 10, 13, 16):
        g.rect(6, yy, 11, 1, "b")
    # whistle diagonal
    g.line(10, 24, 24, 10, "o", 4)
    g.line(11, 23, 23, 11, "O", 2)
    g.ellipse(22, 9, 4, 3, "O")
    g.px(22, 9, "k")
    g.ring(8, 24, 3, 1.5, "O")
    poses["whistle-note"] = g.rows()

    # engraving knife
    g = Grid()
    g.line(5, 23, 15, 13, "b", 4)
    g.line(4, 24, 7, 22, "K", 4)
    g.line(14, 14, 16, 12, "O", 5)
    g.line(17, 11, 24, 4, "W", 4)
    g.line(18, 10, 24, 4, "w", 1)
    g.px(23, 6, ".")  # chipped edge
    poses["chisel-knife"] = g.rows()

    # wax sealed letter
    g = Grid()
    g.rect(3, 6, 22, 16, "y")
    g.rect(3, 6, 22, 1, "w")
    g.line(3, 6, 14, 15, "o", 1)
    g.line(25, 6, 14, 15, "o", 1)
    g.line(4, 22, 11, 15, "o", 1)
    g.line(24, 22, 17, 15, "o", 1)
    g.ellipse(14, 15, 4, 4, "d")
    g.ellipse(13, 14, 2, 2, "D")
    poses["sealed-letter"] = g.rows()

    # valve master map
    g = Grid()
    g.rect(4, 4, 20, 20, "c")
    g.rect(5, 5, 18, 18, "C")
    g.rect(6, 6, 16, 16, "c")
    g.line(7, 11, 21, 11, "w", 2)
    g.line(11, 8, 11, 20, "w", 2)
    g.line(18, 8, 18, 18, "w", 2)
    g.ring(11, 11, 3, 1.5, "O"); g.ring(18, 11, 3, 1.5, "O"); g.ring(18, 19, 2.5, 1, "y")
    g.rect(2, 2, 24, 3, "o"); g.rect(2, 2, 24, 1, "O")
    g.rect(2, 23, 24, 3, "o"); g.rect(2, 25, 24, 1, "O")
    poses["valve-map"] = g.rows()

    # echo copper core cross-section
    g = Grid()
    g.ring(14, 14, 11, 7, "o")
    g.ring(14, 14, 9, 7, "O")
    g.ring(14, 14, 7, 0, "k")
    for a in range(0, 360, 45):
        rad = math.radians(a)
        x, y = round(14 + 8.8 * math.cos(rad)), round(14 + 8.8 * math.sin(rad))
        g.rect(x - 1, y - 1, 2, 2, "e")
    g.ellipse(14, 14, 3, 3, "E")
    poses["pipe-core"] = g.rows()

    # moss-cap seed
    g = Grid()
    g.ellipse(14, 17, 7, 7, "m")
    g.ellipse(14, 15, 5, 6, "e")
    g.ellipse(13, 14, 3, 3, "w")
    g.line(14, 12, 8, 3, "m", 3)
    g.ellipse(7, 5, 5, 3, "M")
    g.line(15, 12, 21, 5, "m", 2)
    g.ellipse(22, 5, 4, 3, "M")
    g.line(14, 23, 11, 27, "b", 1); g.line(14, 23, 17, 27, "b", 1)
    poses["moss-seed"] = g.rows()

    # day-dial emblem
    g = Grid()
    g.ring(14, 14, 12, 9, "o")
    g.ring(14, 14, 11, 9, "O")
    for a in range(0, 360, 30):
        rad = math.radians(a)
        x0, y0 = round(14 + 10 * math.cos(rad)), round(14 + 10 * math.sin(rad))
        x1, y1 = round(14 + 12.5 * math.cos(rad)), round(14 + 12.5 * math.sin(rad))
        g.line(x0, y0, x1, y1, "y", 2)
    g.ellipse(14, 14, 6, 6, "D")
    g.ellipse(15, 14, 5, 5, "O")
    g.line(14, 14, 23, 5, "y", 2)
    poses["day-dial"] = g.rows()

    # trinket: public lamp
    g = Grid()
    g.rect(8, 24, 12, 4, "K"); g.rect(10, 24, 8, 1, "S")
    g.rect(12, 17, 4, 7, "o")
    g.rect(8, 8, 12, 10, "o")
    g.rect(10, 9, 8, 8, "O")
    g.rect(12, 10, 4, 6, "y")
    g.line(7, 7, 13, 2, "o", 2); g.line(20, 7, 14, 2, "o", 2)
    g.rect(11, 1, 6, 3, "O")
    poses["trinket-lamp"] = g.rows()

    # trinket: old lampshade
    g = Grid()
    g.rect(12, 18, 4, 7, "o")
    g.rect(7, 24, 14, 4, "K"); g.rect(9, 24, 10, 1, "o")
    g.line(5, 18, 10, 8, "o", 3); g.line(22, 18, 17, 8, "o", 3)
    g.rect(5, 15, 18, 4, "o")
    g.rect(6, 15, 16, 2, "O")
    g.rect(9, 9, 10, 6, "O")
    g.rect(12, 4, 4, 5, "o")
    g.px(8, 14, "c"); g.px(19, 16, "c"); g.px(14, 12, "c")
    poses["trinket-shade"] = g.rows()

    # trinket: whistle stand
    g = Grid()
    g.rect(4, 23, 20, 5, "b"); g.rect(4, 23, 20, 1, "o")
    g.rect(8, 11, 3, 12, "b"); g.rect(18, 11, 3, 12, "b")
    g.rect(5, 9, 5, 3, "o"); g.rect(17, 9, 5, 3, "o")
    g.rect(6, 6, 17, 4, "O"); g.rect(6, 6, 17, 1, "y")
    g.ellipse(21, 7, 3, 3, "O"); g.px(21, 7, "k")
    g.rect(10, 24, 8, 3, "O")
    poses["trinket-rack"] = g.rows()

    # star badge
    g = Grid()
    pts = []
    for i in range(10):
        r = 12 if i % 2 == 0 else 5
        a = math.radians(-90 + i * 36)
        pts.append((14 + r * math.cos(a), 14 + r * math.sin(a)))
    # scanline fill polygon
    for y in range(1, 27):
        xs = []
        for i in range(len(pts)):
            x1, y1 = pts[i]; x2, y2 = pts[(i + 1) % len(pts)]
            if (y1 <= y < y2) or (y2 <= y < y1):
                xs.append(x1 + (y - y1) * (x2 - x1) / (y2 - y1))
        xs.sort()
        for j in range(0, len(xs) - 1, 2):
            g.rect(math.ceil(xs[j]), y, math.floor(xs[j + 1]) - math.ceil(xs[j]) + 1, 1, "O")
    g.ellipse(14, 14, 4, 4, "y")
    g.ellipse(14, 14, 2, 2, "r")
    poses["star-badge"] = g.rows()

    return poses


def prop_poses() -> dict[str, list[str]]:
    poses = {}

    # ever-burning post lamp with pipe mouth (S/E lamps)
    g = Grid()
    g.rect(6, 24, 16, 4, "K"); g.rect(8, 24, 12, 1, "s")
    g.rect(11, 11, 5, 13, "K"); g.rect(12, 11, 2, 13, "s")
    g.rect(7, 3, 13, 10, "o")
    g.rect(9, 5, 9, 6, "O")
    g.rect(11, 5, 5, 5, "y")
    g.rect(8, 1, 11, 3, "K")
    g.line(4, 16, 11, 12, "o", 3)
    g.rect(2, 13, 5, 5, "O"); g.rect(2, 14, 2, 3, "k")
    poses["everlamp"] = g.rows()

    # relic stone niche
    g = Grid()
    g.rect(3, 5, 22, 23, "s")
    g.ellipse(14, 10, 11, 7, "s")
    g.rect(7, 9, 14, 15, "K")
    g.rect(4, 3, 20, 4, "m")
    g.rect(7, 2, 14, 2, "M")
    g.rect(7, 23, 14, 4, "S")
    g.line(11, 20, 16, 13, "b", 2)
    g.line(16, 13, 19, 10, "W", 2)
    g.px(11, 19, "O")
    poses["relic-niche"] = g.rows()

    # mine tool locker
    g = Grid()
    g.rect(5, 2, 18, 26, "K")
    g.rect(6, 3, 16, 24, "s")
    g.rect(8, 6, 12, 1, "K"); g.rect(8, 9, 12, 1, "K"); g.rect(8, 12, 12, 1, "K")
    g.rect(7, 16, 12, 8, "K")
    g.rect(14, 15, 5, 3, "O")
    g.rect(10, 18, 8, 2, "O")
    g.rect(8, 27, 4, 1, "k"); g.rect(16, 27, 4, 1, "k")
    poses["tool-locker"] = g.rows()

    # pneumatic valve-map cabinet
    g = Grid()
    g.rect(5, 4, 18, 21, "o")
    g.rect(6, 5, 16, 19, "O")
    g.rect(8, 7, 12, 12, "K")
    g.rect(10, 11, 8, 5, "w")
    g.rect(10, 11, 8, 1, "y")
    g.rect(11, 13, 6, 1, "c")
    g.rect(20, 8, 5, 15, "c"); g.rect(21, 8, 3, 15, "C")
    g.rect(21, 1, 3, 8, "c")
    g.rect(4, 23, 20, 4, "K")
    poses["map-cabinet"] = g.rows()

    # brass purge plate (floor pedal)
    g = Grid()
    g.rect(2, 20, 24, 7, "K")
    g.rect(3, 19, 22, 5, "o")
    g.rect(4, 18, 20, 4, "O")
    g.rect(6, 19, 3, 1, "y"); g.rect(18, 19, 3, 1, "y")
    for x in (7, 12, 17):
        g.rect(x, 24, 4, 2, "K")
    g.rect(9, 15, 10, 3, "o"); g.rect(12, 13, 4, 5, "o")
    poses["purge-plate"] = g.rows()

    # steam vent pipe + pressure gauge
    g = Grid()
    g.rect(4, 14, 8, 12, "o"); g.rect(4, 14, 8, 2, "C")
    g.rect(4, 18, 16, 7, "o"); g.rect(4, 18, 16, 2, "O")
    g.ring(18, 11, 6, 0, "o")
    g.ellipse(18, 11, 4, 4, "w")
    g.line(18, 11, 20, 8, "d", 1)
    g.ring(12, 11, 4, 2, "d")
    g.rect(11, 10, 2, 2, "d")
    poses["steam-vent"] = g.rows()

    # warm bypass pipe segment
    g = Grid()
    g.rect(1, 9, 26, 11, "o")
    g.rect(1, 10, 26, 3, "O")
    g.rect(1, 13, 26, 1, "y")
    g.rect(4, 7, 4, 15, "c"); g.rect(20, 7, 4, 15, "c")
    g.rect(5, 7, 1, 15, "C"); g.rect(21, 7, 1, 15, "C")
    poses["pipe-bridge"] = g.rows()

    # gatehouse triple signal bells
    g = Grid()
    g.rect(1, 3, 26, 3, "b"); g.rect(1, 3, 26, 1, "o")
    g.rect(1, 3, 3, 25, "K"); g.rect(24, 3, 3, 25, "K")
    for cx in (7, 14, 21):
        g.rect(cx - 1, 6, 2, 3, "o")
        g.ellipse(cx, 10, 3, 3, "O")
        g.rect(cx - 2, 10, 4, 4, "O")
        g.rect(cx - 3, 13, 6, 2, "o")
        g.rect(cx - 3, 13, 6, 1, "O")
        g.rect(cx - 1, 15, 2, 1, "k")
    g.line(21, 16, 21, 24, "y", 1)
    poses["gate-bell"] = g.rows()

    # bridgehead carved stone tablet
    g = Grid()
    g.rect(4, 3, 20, 23, "s")
    g.rect(5, 4, 16, 20, "S")
    g.rect(3, 2, 22, 4, "m")
    g.rect(5, 1, 18, 2, "M")
    g.ring(11, 9, 3, 1.8, "k"); g.ring(17, 9, 3, 1.8, "k")
    g.rect(8, 15, 12, 2, "k"); g.rect(9, 19, 10, 2, "k")
    g.rect(3, 26, 22, 2, "K")
    poses["stone-tablet"] = g.rows()

    # chain-shutter totem
    g = Grid()
    g.rect(3, 2, 22, 4, "K")
    for x in (5, 10, 15, 20):
        g.rect(x, 6, 3, 20, "K")
        g.rect(x, 25, 3, 3, "s")
    g.rect(3, 10, 22, 2, "s"); g.rect(3, 18, 22, 2, "s")
    g.line(4, 5, 22, 24, "o", 3)
    g.line(5, 5, 23, 24, "O", 1)
    g.rect(12, 13, 6, 6, "o"); g.rect(14, 15, 2, 2, "k")
    poses["chain-shutter"] = g.rows()

    # outer ring drive lever on iron quadrant (gatehouse lever)
    g = Grid()
    g.rect(4, 22, 20, 6, "K")
    g.rect(6, 23, 16, 3, "s")
    g.ring(14, 21, 8, 5, "o")
    g.ring(14, 21, 7, 5, "O")
    g.line(14, 20, 22, 4, "o", 4)
    g.line(14, 20, 22, 4, "O", 2)
    g.ellipse(23, 4, 4, 4, "r")
    g.ellipse(23, 4, 2, 2, "R")
    g.px(14, 21, "k")
    poses["outer-lever"] = g.rows()

    # inner station main lever seat with safety brace (for E8 lever brace)
    g = Grid()
    g.rect(3, 23, 22, 5, "K")
    g.rect(5, 14, 9, 10, "s")
    g.rect(7, 11, 5, 4, "K")
    # main lever angled right-up
    g.line(12, 16, 23, 5, "o", 4)
    g.line(13, 15, 23, 5, "O", 2)
    g.ellipse(24, 4, 3, 3, "d")
    # safety brace claw under lever
    g.rect(17, 20, 4, 4, "C")
    g.line(16, 20, 21, 16, "C", 3)
    g.rect(4, 25, 3, 2, "O"); g.rect(21, 25, 3, 2, "O")
    poses["main-lever-brace"] = g.rows()

    return poses


def frost_poses() -> dict[str, list[str]]:
    def draw_husk(mode: str) -> list[str]:
        g = Grid()
        # offsets for posture
        hx, hy = 0, 0  # body lean x, y
        if mode == "idle-b":
            hy = -1
        elif mode == "lunge-windup":
            hx, hy = -3, 2
        elif mode == "lunge-strike":
            hx, hy = 3, 1

        if mode == "shatter-a":
            # splitting husk with bright cyan fissures
            g.ellipse(11, 10, 6, 6, "f")
            g.ellipse(19, 12, 5, 6, "f")
            g.ellipse(9, 20, 5, 5, "U")
            g.ellipse(20, 21, 5, 4, "U")
            g.line(14, 4, 14, 25, "e", 2)
            g.px(4, 9, "u"); g.px(25, 7, "e"); g.px(5, 24, "e"); g.px(26, 23, "u")
            return g.rows()

        if mode == "shatter-b":
            # shards dispersing outward (pre/post shatter state for future combat)
            for (cx, cy, r) in [(5, 6, 3), (22, 5, 3), (3, 18, 3), (24, 19, 3), (12, 25, 3), (19, 25, 2)]:
                g.ellipse(cx, cy, r, r, "f")
                g.px(cx, cy - 1, "u")
            g.px(14, 10, "e"); g.px(15, 12, "e"); g.px(12, 14, "E"); g.px(16, 16, "e")
            return g.rows()

        # legs
        g.rect(8 + hx // 2, 20, 5, 6, "F")
        g.rect(16 + hx // 2, 20, 5, 6, "F")
        g.rect(7 + hx // 2, 24, 6, 3, "U")
        g.rect(15 + hx // 2, 24, 7, 3, "U")
        # torso hunched shell
        g.ellipse(14 + hx, 15 + hy, 9, 8, "F")
        g.ellipse(14 + hx, 14 + hy, 8, 7, "f")
        g.ellipse(12 + hx, 12 + hy, 5, 4, "U")
        # ice spikes on back (left side facing right)
        g.line(7 + hx, 10 + hy, 3 + hx, 4 + hy, "u", 3)
        g.line(10 + hx, 8 + hy, 8 + hx, 2 + hy, "u", 2)
        # embedded rusted copper scraps
        g.rect(16 + hx, 17 + hy, 4, 3, "o")
        # inner glowing core crack
        g.line(13 + hx, 12 + hy, 15 + hx, 18 + hy, "e", 2)
        g.px(13 + hx, 13 + hy, "y" if mode == "lunge-strike" else "e")
        # head
        g.ellipse(16 + hx, 7 + hy, 6, 5, "U")
        g.ellipse(17 + hx, 7 + hy, 5, 4, "u")
        g.rect(15 + hx, 7 + hy, 2, 2, "e")
        g.rect(19 + hx, 7 + hy, 2, 2, "e")

        if mode == "lunge-windup":
            # arm pulled back to the left
            g.line(8, 13 + hy, 2, 9 + hy, "f", 4)
            g.line(4, 8 + hy, 1, 6 + hy, "u", 2)
        elif mode == "lunge-strike":
            # long ice claw reaching forward to the right
            g.line(18 + hx - 2, 14 + hy, 25, 12 + hy, "f", 4)
            g.line(24, 11 + hy, 27, 10 + hy, "u", 2)
            g.line(24, 13 + hy, 27, 14 + hy, "u", 1)
        else:
            g.ellipse(6 + hx, 17 + hy, 3, 4, "U")
            g.ellipse(22 + hx, 16 + hy, 3, 4, "f")
            g.px(5 + hx, 19 + hy, "u")
        return g.rows()

    return {k: draw_husk(k) for k in (
        "idle-a", "idle-b", "lunge-windup", "lunge-strike", "shatter-a", "shatter-b"
    )}


def make_spec(name: str, poses: dict[str, list[str]], origin=(2, 2)) -> dict:
    order = list(poses.keys())
    return {
        "schema": "codeart2d.pixelspec.v1",
        "name": name,
        "canvas": [32, 32],
        "anchor_px": [16, 31],
        "palette": PALETTE,
        "outline": {"mode": "solid", "color": "k"},
        "poses": poses,
        "layers": [{"name": "art", "z": 0, "origin": list(origin), "rows": order[0]}],
        "frames": [{"name": n, "layers": {"art": {"rows": n}}} for n in order],
    }


def next_run_dir() -> Path:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    n = 1
    while (OUT_DIR / f"run-{n}").exists():
        n += 1
    d = OUT_DIR / f"run-{n}"
    d.mkdir(parents=True)
    return d


_RUN_DIR: Path | None = None


def build_one(key: str, spec: dict) -> list[str]:
    global _RUN_DIR
    if _RUN_DIR is None:
        _RUN_DIR = next_run_dir()
    run_dir = _RUN_DIR
    SPEC_DIR.mkdir(parents=True, exist_ok=True)
    VERIFY.mkdir(parents=True, exist_ok=True)
    spec_path = SPEC_DIR / f"{key}.pixelspec.json"
    spec_path.write_text(json.dumps(spec, ensure_ascii=False, indent=1), encoding="utf-8")
    out_dir = run_dir / key
    cmd = [
        sys.executable, str(RENDERER),
        "--spec", str(spec_path),
        "--output-dir", str(out_dir),
        "--preview-scale", "5",
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8")
    if res.returncode != 0:
        print(res.stdout)
        print(res.stderr)
        raise RuntimeError(f"render_pixelspec failed for {key}: {res.returncode}")

    names = [f["name"] for f in spec["frames"]]
    frames_dir = out_dir / "base" / "frames"
    pngs = [frames_dir / f"{n}.png" for n in names]
    qa_report = run_dir / f"{key}-qa.json"
    qa_review = run_dir / f"{key}-review.png"
    qa = subprocess.run(
        [
            sys.executable, str(PIXEL_QA),
            "--input", *[str(p) for p in pngs],
            "--palette", str(spec_path),
            "--strict",
            "--report", str(qa_report),
            "--review", str(qa_review),
            "--scales", "1,4",
        ],
        capture_output=True, text=True, encoding="utf-8",
    )
    if qa.returncode != 0:
        print(qa.stdout)
        print(qa.stderr)
        raise RuntimeError(f"pixel_qa failed for {key}: {qa.returncode}")

    strip = Image.new("RGBA", (32 * len(names), 32), (0, 0, 0, 0))
    for i, p in enumerate(pngs):
        im = Image.open(p).convert("RGBA")
        if im.size != (32, 32):
            raise RuntimeError(f"Unexpected frame size {im.size} at {p}")
        strip.paste(im, (i * 32, 0))
    strip.save(DEST / f"{key}.png")
    print(f"[OK] {key}: {len(names)} frames packed -> public/assets/art/{key}.png ({strip.size})")
    return names


def main() -> None:
    DEST.mkdir(parents=True, exist_ok=True)
    manifest = {
        "cell": 32,
        "icons": build_one("story-icons", make_spec("story-icons", icon_poses())),
        "props": build_one("story-props", make_spec("story-props", prop_poses())),
        "frostHusk": build_one("frost-husk", make_spec("frost-husk", frost_poses())),
    }
    (DEST / "story-pack.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps({k: (len(v) if isinstance(v, list) else v) for k, v in manifest.items()}))


if __name__ == "__main__":
    main()
