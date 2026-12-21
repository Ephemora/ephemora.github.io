#!/usr/bin/env python3
"""Fetch PBR surface sets for the EPHEMØRA playground from ambientCG (CC0).

Usage:
    python3 scripts/blender/fetch_surfaces.py [assetId ...]

Without arguments, downloads the selected winner sets into
.qoder-scratch/asset-first/surfaces/raw/ as <AssetId>_1K-JPG.zip.

Selection was made via the ambientCG API
(https://ambientcg.com/api/v2/full_json?include=assets&limit=40&dataType=Material&category=<Cat>)
plus visual review of 512px thumbnails; see
.qoder-scratch/asset-first/surfaces/CANDIDATES.md for the rationale.

Every URL is HEAD-checked (expect 302) before download; 404/403 aborts.
"""
import sys
import urllib.request
from pathlib import Path

RAW = Path(__file__).resolve().parents[2] / ".qoder-scratch/asset-first/surfaces/raw"

WINNERS = [
    "Asphalt033",   # campus roads / parking
    "Gravel043",    # rally stage, verges, driveways
    "Ground106",    # forest trails, jumps, banks
    "Grass004",     # campus lawn, forest edge
    "Concrete030",  # plazas, foundations, ramps
    "Rock064",      # banks, retaining walls, rock edges
]

BASE = "https://ambientcg.com/get?file={asset}_1K-JPG.zip"


def head_ok(url: str) -> bool:
    req = urllib.request.Request(url, method="HEAD")
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status in (200, 302)
    except urllib.error.HTTPError as e:
        print(f"  HEAD {e.code} for {url}", file=sys.stderr)
        return False


def fetch(asset: str) -> Path:
    url = BASE.format(asset=asset)
    if not head_ok(url):
        raise SystemExit(f"ABORT: {asset} not available at {url}")
    dest = RAW / f"{asset}_1K-JPG.zip"
    dest.parent.mkdir(parents=True, exist_ok=True)
    with urllib.request.urlopen(url, timeout=120) as r, open(dest, "wb") as f:
        f.write(r.read())
    print(f"{asset}: {dest.stat().st_size:,} bytes -> {dest}")
    return dest


if __name__ == "__main__":
    for a in (sys.argv[1:] or WINNERS):
        fetch(a)
