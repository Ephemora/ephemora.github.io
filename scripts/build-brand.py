#!/usr/bin/env python3
"""Erzeugt das EPHEMORA-Markenpack: public/brand/*.svg, public/brand/png/* und src/app/icon.svg.

Ausgangspunkt ist immer der Fraunces-Schnitt, den die Website selbst ausliefert.
Die Datei wird ueber den Namensdatensatz und den U+00D8-Glyphen gefunden, nicht
ueber einen Hash-Namen — sonst laeuft der Generator nach jedem Build ins Leere.
Vorher `npx next build` fahren.

Benoetigt fontTools und brotli:
    python3 -m venv .venv-brand && .venv-brand/bin/pip install fonttools brotli
    .venv-brand/bin/python scripts/build-brand.py

Kein <text>-Element: die Auslieferung darf nicht von einer installierten Schrift
abhaenigen. Das gesamte Ø traegt Ember, der Rest die Markenfarbe.

Der Rand jeder Datei kommt aus den echten Glyphengrenzen (BoundsPen), nicht aus
einer angenommenen Versalhoehe — sonst beschneidet die ViewBox die Wortmarke.

Zusaetzlich schreibt das Skript public/brand/paths/ephemora-brand-paths.json:
der echte Ø-Glyph-Pfad aus dem Wordmark-Run (Font-Einheiten, y nach oben) plus
upem, Versalhoehe und Tintenrand — die Quell-Wahrheit fuer 3D-Verbraucher wie
src/components/three/WaxSeal.tsx, die das Zeichen als Pfad fuellen, nicht als
Systemfont setzen duerfen. Dort liegen auch die gemessenen Mark-Konstanten.
"""
from fontTools.ttLib import TTFont
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.varLib import instancer
import glob
import json
import os
import sys

MEDIA = ".next/static/media"
OUT = "public/brand"
PNG = os.path.join(OUT, "png")
FAVICON = "src/app/icon.svg"

WEIGHT = 650          # entspricht der Wortmarke auf der Startseite
OPTICAL = 24          # font-optical-sizing: auto bei Kopfzeilengroesse
TRACKING = -0.045     # em, wie in home.module.css .wordmark
PAD = 0.02            # Anteil der Wortbreite, damit Rundungen nicht beschnitten werden

CARBON = "#0A0C0F"
PAPER = "#E9E7E2"
EMBER = "#E8543F"

# Am echten Fraunces-Glyphen Ø gemessen (wght 650, opsz 24, upem 2000, Versalhoehe 1472):
#   Ring-Aussendurchmesser 1442, Ringdicke 373, Schraegstrich 51.05 Grad,
#   senkrechte Strichdicke 73. Nachrechnen mit scripts/measure-glyph.py.
CAP = 1472.0
RING_DIAMETER = 1442.0 / CAP      # 0.9796 — Anteil der Versalhoehe
RING_WEIGHT = 373.0 / CAP         # 0.2534 — traegt den Ring bei jeder Groesse
SLASH_RUN = 1231.0 / CAP          # 0.8363 — waagerechte Erstreckung des Schraegstrichs
SLASH_RISE = 1523.0 / CAP         # 1.0347 — senkrechte Erstreckung (51.05 Grad)
SLASH_WEIGHT = 73.0 / CAP         # 0.0496 — die echte, sehr feine Strichdicke
SLASH_WEIGHT_MIN = 0.14           # Verstaerkung fuer App-Icons ab 16 px


def find_font():
    """Der Fraunces-Schnitt mit Ø, den der letzte Build ausgespielt hat."""
    candidates = []
    for path in sorted(glob.glob(os.path.join(MEDIA, "*.woff2"))):
        try:
            font = TTFont(path)
        except Exception:
            continue
        family = font["name"].getDebugName(1) or ""
        if "Fraunces" in family and 0x00D8 in (font.getBestCmap() or {}):
            candidates.append((path, font))
    if not candidates:
        sys.exit(f"Kein Fraunces mit Ø in {MEDIA} — zuerst `npx next build` fahren.")
    if len(candidates) > 1:
        sys.exit("Mehr als ein Fraunces mit Ø gefunden: " + ", ".join(p for p, _ in candidates))
    return candidates[0]


path, source = find_font()
print(f"Quelle: {path}")
font = instancer.instantiateVariableFont(source, {"wght": WEIGHT, "opsz": OPTICAL}, updateFontNames=False)
upem = font["head"].unitsPerEm
cmap = font.getBestCmap()
glyphset = font.getGlyphSet()
hmtx = font["hmtx"]

_cache = {}


def glyph(ch):
    """Pfad, Vorschub und Tintenrand eines Glyphen in Font-Einheiten."""
    if ch not in _cache:
        name = cmap[ord(ch)]
        pen = SVGPathPen(glyphset)
        bounds = BoundsPen(glyphset)
        glyphset[name].draw(pen)
        glyphset[name].draw(bounds)
        _cache[ch] = (pen.getCommands(), hmtx[name][0], bounds.bounds)
    return _cache[ch]


def draw_run(text, scale, fill):
    """Ein Wort als Gruppe in Wort-Origin. Tracking pro Glyphe, Farbe pro Wort.

    Gibt (Gruppen-Inhalt, Vorschub, Tintenrand in Wortkoordinaten) zurueck.
    """
    inner = []
    cursor = 0.0
    box = None
    for ch in text:
        d, adv, (gx0, gy0, gx1, gy1) = glyph(ch)
        inner.append(f'<path d="{d}" transform="translate({cursor:.2f} 0) scale({scale:.5f} {-scale:.5f})"/>')
        left = cursor + gx0 * scale
        right = cursor + gx1 * scale
        top = -gy1 * scale                       # y nach oben ist im SVG negativ
        bottom = -gy0 * scale
        box = (left, top, right, bottom) if box is None else (
            min(box[0], left), min(box[1], top), max(box[2], right), max(box[3], bottom))
        cursor += adv * scale + TRACKING * scale * upem
    advance = cursor - TRACKING * scale * upem   # das letzte Wort traegt kein Nachtracking
    return "".join(inner), advance, box


def wordmark_body(ink, size=2):
    """EPHEM + Ø + RA. Das gesamte Ø traegt Ember, genau wie der Wordmark im Kopf
    der Startseite (`<span className="text-ember">Ø</span>`)."""
    scale = 14.0 / upem * size
    parts = []
    box = None
    x = 0.0
    for text, fill in (("EPHEM", ink), ("Ø", EMBER), ("RA", ink)):
        inner, advance, run_box = draw_run(text, scale, fill)
        shifted = (run_box[0] + x, run_box[1], run_box[2] + x, run_box[3])
        box = shifted if box is None else (
            min(box[0], shifted[0]), min(box[1], shifted[1]),
            max(box[2], shifted[2]), max(box[3], shifted[3]))
        parts.append(f'<g fill="{fill}" transform="translate({x:.2f} 0)">{inner}</g>')
        x += advance
    pad = (box[2] - box[0]) * PAD
    return "".join(parts), box[0] - pad, box[1] - pad, (box[2] - box[0]) + 2 * pad, (box[3] - box[1]) + 2 * pad


def mark_body(size=100, ring=PAPER, bar=EMBER, fill=None, slash="exact"):
    """Das Ø-Zeichen als Marke, abgeleitet aus den Massen des echten Glyphen:
    derselbe Ring, derselbe Winkel.

    slash="exact"  die echte Strichdicke — fuer die Wortmarke und alles ab 40 px
    slash="bold"   auf SLASH_WEIGHT_MIN verstaerkt — fuer App-Icons ab 16 px
    """
    cap = size * 0.64
    cx = cy = size / 2
    d = RING_DIAMETER * cap
    stroke = RING_WEIGHT * cap
    r = (d - stroke) / 2
    dx = SLASH_RUN * cap
    dy = SLASH_RISE * cap
    bar_w = SLASH_WEIGHT_MIN * d if slash == "bold" else SLASH_WEIGHT * cap
    tile_rect = f'<rect width="{size}" height="{size}" rx="{size*0.19:.1f}" fill="{fill}"/>' if fill else ""
    return (
        f'{tile_rect}'
        f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{r:.2f}" fill="none" stroke="{ring}" stroke-width="{stroke:.2f}"/>'
        f'<path d="M{cx-dx/2:.2f} {cy+dy/2:.2f} L{cx+dx/2:.2f} {cy-dy/2:.2f}" stroke="{bar}" '
        f'stroke-width="{bar_w:.2f}" stroke-linecap="round"/>'
    )


def svg(x, y, w, h, body):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x:.2f} {y:.2f} {w:.2f} {h:.2f}" '
            f'width="{w:.2f}" height="{h:.2f}" role="img" aria-label="EPHEMØRA">'
            f'<title>EPHEMØRA</title>{body}</svg>')


def tile(x, y, w, h, fill):
    return f'<rect x="{x:.2f}" y="{y:.2f}" width="{w:.2f}" height="{h:.2f}" fill="{fill}"/>'


def wordmark_svg(ink, bg=None, size=2):
    body, x, y, w, h = wordmark_body(ink, size)
    return svg(x, y, w, h, (tile(x, y, w, h, bg) if bg else "") + body)


def mark_svg(size=64, bg=None, ring=PAPER, bar=EMBER, slash="exact"):
    return svg(0, 0, size, size, mark_body(size, ring, bar, fill=bg, slash=slash))


def lockup_svg(ink, stacked):
    """Marke und Wortmarke zu einem Block gefuegt. Der Ø-Ring traegt Ember, genau wie
    in der Wortmarke, damit beide dasselbe Zeichen zeigen."""
    mark = 100.0
    body, wx, wy, ww, wh = wordmark_body(ink)
    scale = (mark * 0.62) / wh      # Wortmarke auf Ringhoehe, damit beide gleich schwer wirken
    ww, wh = ww * scale, wh * scale
    word = f'<g transform="scale({scale:.5f})">{body}</g>'

    if stacked:
        gap = mark * 0.22
        total_w = max(mark, ww)
        total_h = mark + gap + wh
        parts = [
            f'<g transform="translate({(total_w-mark)/2:.2f} 0)">{mark_body(int(mark), ring=EMBER)}</g>',
            f'<g transform="translate({(total_w-ww)/2 - wx*scale:.2f} {mark+gap - wy*scale:.2f})">{word}</g>',
        ]
    else:
        gap = mark * 0.30
        total_w = mark + gap + ww
        total_h = max(mark, wh)
        parts = [
            f'<g transform="translate(0 {(total_h-mark)/2:.2f})">{mark_body(int(mark), ring=EMBER)}</g>',
            f'<g transform="translate({mark+gap - wx*scale:.2f} {(total_h-wh)/2 - wy*scale:.2f})">{word}</g>',
        ]
    return svg(0, 0, total_w, total_h, "".join(parts))


os.makedirs(OUT, exist_ok=True)
os.makedirs(PNG, exist_ok=True)

artifacts = {
    # Namensregel: Der Suffix nennt den Hintergrund, fuer den die Datei gedacht ist.
    # Wortmarke und Strichmarke ab 40 px, die gefuellten Marken als App-Icon ab 16 px.
    "ephemora-wordmark-on-light.svg": wordmark_svg(CARBON),
    "ephemora-wordmark-on-dark.svg": wordmark_svg(PAPER),
    "ephemora-mark-on-light.svg": mark_svg(ring=CARBON),
    "ephemora-mark-on-dark.svg": mark_svg(ring=PAPER),
    "ephemora-mark-filled-on-light.svg": mark_svg(bg=PAPER, ring=CARBON, slash="bold"),
    "ephemora-mark-filled-on-dark.svg": mark_svg(bg=CARBON, ring=PAPER, slash="bold"),
    "ephemora-lockup-horizontal-on-light.svg": lockup_svg(CARBON, False),
    "ephemora-lockup-horizontal-on-dark.svg": lockup_svg(PAPER, False),
    "ephemora-lockup-stacked-on-light.svg": lockup_svg(CARBON, True),
    "ephemora-lockup-stacked-on-dark.svg": lockup_svg(PAPER, True),
}

for name, content in artifacts.items():
    with open(os.path.join(OUT, name), "w", encoding="utf-8") as fh:
        fh.write(content)
    print(f"{name:46s} {len(content):>7d} bytes")

# Das Favicon kommt aus derselben Quelle wie die Marke, damit die beiden nicht
# auseinanderlaufen koennen.
favicon = mark_svg(64, bg=CARBON, ring=PAPER, slash="bold")
with open(FAVICON, "w", encoding="utf-8") as fh:
    fh.write(favicon)
print(f"{FAVICON:46s} {len(favicon):>7d} bytes")

# ---------------------------------------------------------------------------
# Pfad-Quelle fuer 3D-Verbraucher (WaxSeal): der echte Ø-Glyph aus dem
# Wordmark-Run in Font-Einheiten (y nach oben), nicht die transformierte
# SVG-Kopie — der Verbraucher skaliert selbst und bleibt an upem/cap gekoppelt.
def brand_paths():
    d, _adv, (gx0, gy0, gx1, gy1) = glyph("Ø")
    # Die dokumentierten Mark-Konstanten (Skriptkopf, auf 4 Stellen gefuehrt —
    # SLASH_RISE steht dort als 1.0347, die groessere Darstellung der Messung
    # 1523/1472). Sie beschreiben die Marke unabhaengig von der Glyphen-Auflösung.
    return {
        "source": "Fraunces wght 650, opsz 24 — der Ø-Glyph aus dem Wordmark-Run (EPHEM+Ø+RA), Font-Einheiten, y nach oben",
        "glyph": {
            "d": d,
            "upem": upem,
            "cap": int(CAP),
            "bounds": [round(gx0, 2), round(gy0, 2), round(gx1, 2), round(gy1, 2)],
        },
        "mark": {
            "RING_DIAMETER": 0.9796,
            "RING_WEIGHT": 0.2534,
            "SLASH_RUN": 0.8363,
            "SLASH_RISE": 1.0347,
            "SLASH_WEIGHT": 0.0496,
            "SLASH_BOLD": SLASH_WEIGHT_MIN,
        },
    }

PATHS = os.path.join(OUT, "paths")
os.makedirs(PATHS, exist_ok=True)
paths_file = os.path.join(PATHS, "ephemora-brand-paths.json")
with open(paths_file, "w", encoding="utf-8") as fh:
    json.dump(brand_paths(), fh, ensure_ascii=False, indent=2)
    fh.write("\n")
print(f"{paths_file:46s} {os.path.getsize(paths_file):>7d} bytes")
