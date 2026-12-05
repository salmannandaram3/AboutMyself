"""Turn the project's Anton into a small outline JSON for the Skills scene.

Run:  python tools/build_anton_typeface.py

In:   public/fonts/anton-400.woff2   (the same file the page already loads)
Out:  public/media/fonts/anton.typeface.json

The format is deliberately tiny: font units (y up), one advance per glyph and
an SVG-like command string. src/flow/skillsScene.js turns those commands into
THREE.Shape paths and extrudes them, so no font loader or extra addon is
needed. Only glyph outlines are exported - the letterforms are Anton's own.
"""

import json
import os

from fontTools.pens.basePen import BasePen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "public", "fonts", "anton-400.woff2")
OUT = os.path.join(ROOT, "public", "media", "fonts", "anton.typeface.json")

# Printable ASCII plus the handful of marks the section sets. Anything else is
# skipped: the scene never renders text that is not already in the page.
EXTRA = "\u00b7\u2013\u2014\u2019\u2018\u201c\u201d\u2026\u00e9"
CHARS = "".join(chr(c) for c in range(32, 127)) + EXTRA


class OutlinePen(BasePen):
    """Collect contours as compact y-up commands."""

    def __init__(self, glyphSet):
        super().__init__(glyphSet)
        self.parts = []

    @staticmethod
    def _p(p):
        return f"{round(p[0])} {round(p[1])}"

    def _moveTo(self, p):
        self.parts.append("M " + self._p(p))

    def _lineTo(self, p):
        self.parts.append("L " + self._p(p))

    def _curveToOne(self, p1, p2, p3):
        self.parts.append("C %s %s %s" % (self._p(p1), self._p(p2), self._p(p3)))

    def _qCurveToOne(self, p1, p2):
        self.parts.append("Q %s %s" % (self._p(p1), self._p(p2)))

    def _closePath(self):
        self.parts.append("Z")

    def _endPath(self):
        # open contours (rare in a display face) still need to be filled
        if self.parts and self.parts[-1] != "Z":
            self.parts.append("Z")


def main():
    if not os.path.exists(SRC):
        raise SystemExit("missing %s" % os.path.relpath(SRC, ROOT))

    font = TTFont(SRC)
    upem = font["head"].unitsPerEm
    glyphSet = font.getGlyphSet()
    cmap = font.getBestCmap()
    hmtx = font["hmtx"]

    cap = 0
    if ord("H") in cmap:
        bounds = BoundsPen(glyphSet)
        glyphSet[cmap[ord("H")]].draw(bounds)
        if bounds.bounds:
            cap = round(bounds.bounds[3])

    glyphs = {}
    for ch in CHARS:
        code = ord(ch)
        if code not in cmap:
            continue
        name = cmap[code]
        pen = OutlinePen(glyphSet)
        glyphSet[name].draw(pen)
        glyphs[ch] = {
            "advance": hmtx[name][0],
            "path": " ".join(pen.parts),
        }

    data = {
        "family": font["name"].getDebugName(1) or "Anton",
        "unitsPerEm": upem,
        "capHeight": cap or round(upem * 0.73),
        "ascender": font["hhea"].ascent,
        "descender": font["hhea"].descent,
        "glyphs": glyphs,
    }

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(data, f, separators=(",", ":"))
    kb = os.path.getsize(OUT) / 1024
    print("wrote %s  (%d glyphs, %.1f kB)" % (os.path.relpath(OUT, ROOT), len(glyphs), kb))


if __name__ == "__main__":
    main()
