#!/usr/bin/env python3
"""Misst am echten Fraunces-Glyphen Ø die Massen, die scripts/build-brand.py als
Konstanten eintragen sind: Ring-Aussendurchmesser, Ringdicke, Lage und Winkel des
Schraegstrichs, senkrechte Strichdicke. Nur lesen, kein Produkt-File.

    .venv-brand/bin/python scripts/measure-glyph.py
"""
from fontTools.ttLib import TTFont
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.recordingPen import RecordingPen
from fontTools.varLib import instancer
import glob
import sys

WEIGHT, OPTICAL = 650, 24


def find_font():
    for path in sorted(glob.glob(".next/static/media/*.woff2")):
        try:
            font = TTFont(path)
        except Exception:
            continue
        if "Fraunces" in (font["name"].getDebugName(1) or "") and 0x00D8 in (font.getBestCmap() or {}):
            return path, font
    sys.exit("Kein Fraunces mit Ø gefunden — zuerst `npx next build` fahren.")


def contours(glyphset, name):
    """Echte Umrisspunkte: Kurven werden gleichmaessig abgetastet.

    Die Ops heissen je nach Pen-Typ moveto/move, curveTo/curve — deshalb wird
    nur nach der Stammform unterschieden.
    """
    rec = RecordingPen()
    glyphset[name].draw(rec)
    out, cur = [], []

    def sample_quad(a, b, c, n=24):
        for i in range(1, n + 1):
            t = i / n
            yield ((1 - t) ** 2 * a[0] + 2 * (1 - t) * t * b[0] + t ** 2 * c[0],
                   (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * b[1] + t ** 2 * c[1])

    def sample_cubic(a, b, c, d, n=24):
        for i in range(1, n + 1):
            t = i / n
            yield ((1 - t) ** 3 * a[0] + 3 * (1 - t) ** 2 * t * b[0]
                   + 3 * (1 - t) * t ** 2 * c[0] + t ** 3 * d[0],
                   (1 - t) ** 3 * a[1] + 3 * (1 - t) ** 2 * t * b[1]
                   + 3 * (1 - t) * t ** 2 * c[1] + t ** 3 * d[1])

    def quad_chain(p0, ctrl, pn):
        if len(ctrl) == 1:
            yield from sample_quad(p0, ctrl[0], pn)
            return
        # Zwischen den Off-Curve-Punkten liegen On-Curve-Mittelpunkte.
        mids = [((ctrl[i][0] + ctrl[i + 1][0]) / 2, (ctrl[i][1] + ctrl[i + 1][1]) / 2)
                for i in range(len(ctrl) - 1)]
        segs = [(p0, ctrl[0], mids[0])]
        for i in range(1, len(mids)):
            segs.append((mids[i - 1], ctrl[i], mids[i]))
        segs.append((mids[-1], ctrl[-1], pn))
        for a, b, c in segs:
            yield from sample_quad(a, b, c)

    for op, pts in rec.value:
        kind = op.lower()
        if kind.startswith("move"):
            if len(cur) > 2:
                out.append(cur)
            cur = [pts[0]]
        elif kind.startswith("line"):
            cur.append(pts[0])
        elif kind.startswith("qcurv"):
            cur.extend(quad_chain(cur[-1], pts[:-1], pts[-1]))
        elif kind.startswith("curv"):
            cur.extend(sample_cubic(cur[-1], pts[0], pts[1], pts[2]))
        elif kind.startswith(("close", "end")):
            if len(cur) > 2:
                out.append(cur)
            cur = []
    if len(cur) > 2:
        out.append(cur)
    return out


def spans_at(contour, y):
    """Waagerechte Schnitte durch eine geschlossene Kontur, sortiert."""
    xs = []
    pts = contour + [contour[0]]
    for a, b in zip(pts, pts[1:]):
        if (a[1] <= y < b[1]) or (b[1] <= y < a[1]):
            t = (y - a[1]) / (b[1] - a[1])
            xs.append(a[0] + t * (b[0] - a[0]))
    xs.sort()
    return [(xs[i], xs[i + 1]) for i in range(0, len(xs) - 1, 2)]


path, source = find_font()
print(f"Quelle: {path}")
font = instancer.instantiateVariableFont(source, {"wght": WEIGHT, "opsz": OPTICAL}, updateFontNames=False)
upem = font["head"].unitsPerEm
cmap = font.getBestCmap()
glyphset = font.getGlyphSet()

for ch in ("O", "Ø"):
    bp = BoundsPen(glyphset)
    glyphset[cmap[ord(ch)]].draw(bp)
    x0, y0, x1, y1 = bp.bounds
    cs = contours(glyphset, cmap[ord(ch)])
    print(f"\n{ch}: upem={upem} bounds=({x0:.0f},{y0:.0f})-({x1:.0f},{y1:.0f}) "
          f"breite={x1-x0:.0f} hoehe={y1-y0:.0f} konturen={len(cs)}")
    for frac in (0.25, 0.5, 0.75):
        y = y0 + (y1 - y0) * frac
        row = [f"{s[0]:.0f}-{s[1]:.0f}({s[1]-s[0]:.0f})" for c in cs for s in spans_at(c, y)]
        print(f"  y={frac:.2f}  schnitte: {row}")
    for i, c in enumerate(cs):
        cx = [p[0] for p in c]
        cy = [p[1] for p in c]
        print(f"  kontur{i}: x {min(cx):.0f}..{max(cx):.0f}  y {min(cy):.0f}..{max(cy):.0f}  punkte={len(c)}")
