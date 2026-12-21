#!/usr/bin/env python3
"""
fetch_vegetation.py — ECHTE CC0-Vegetationsmodelle von Poly Haven herunterladen.

For each chosen slug we download the glTF "1k" package: the main .gltf, its
shared .bin geometry and every referenced texture (textures/*.jpg). Each file's
md5 is verified against the Poly Haven /files/<slug> API. Everything lands in
  .qoder-scratch/asset-first/vegetation/raw/<slug>/
mirroring the relative include paths so the .gltf can be opened in place.

Poly Haven license: every asset is CC0 1.0 Universal
(https://polyhaven.com/license). The API requires a descriptive User-Agent.
"""
import json
import os
import sys
import time
import hashlib
import urllib.request

UA = {"User-Agent": "EPHEMORA-playground-asset-forge/1.0 (nextjs+three; contact: lead)"}
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RAW = os.path.join(ROOT, ".qoder-scratch", "asset-first", "vegetation", "raw")
RESOLUTION = "1k"

# Curation for a Central-European conifer / off-road forest campus.
CHOSEN = [
    # trees: mature conifers + saplings + one broadleaf
    "fir_tree_01", "pine_tree_01", "fir_sapling_medium", "pine_sapling_small",
    "tree_small_02",
    # undergrowth: grass tufts, shrubs, forest-edge wildflowers
    "grass_medium_01", "grass_medium_02", "shrub_01", "shrub_03",
    "nettle_plant", "dandelion_01", "celandine_01",
    # forest floor: roots, stumps, dead wood, branches
    "pine_roots", "root_cluster_01", "single_root", "tree_stump_01",
    "tree_stump_02", "dead_tree_trunk", "dry_branches_medium_01",
    # rocks: temperate forest stones + a mossy set
    "rock_07", "rock_09", "boulder_01", "stone_01", "rock_moss_set_01",
]

REJECTED = {
    "island_tree_01": "Coastal tree, wind-sculpted coastal canopy — wrong biome (inland conifer campus).",
    "jacaranda_tree": "Subtropical/tropical broadleaf (Jacaranda), 18 m wide multi-trunk — wrong biome.",
    "fir_sapling": "Redundant with fir_sapling_medium (young fir) — dropped for a tighter, varied tree set.",
    "grass_bermuda_01": "Bermuda grass is a warm-season lawn grass, not typical Central-European conifer forest floor.",
    "sand_rocks_small_01": "Coastal shoreline rocks + sand — wrong biome for a forest floor.",
    "namaqualand_stones_01": "Karoo desert quartz stones from South Africa — desert biome, not a forest.",
    "root_cluster_02": "Redundant with root_cluster_01 — skipped to keep the forest-object set tight.",
    "dead_tree_trunk_02": "Redundant with dead_tree_trunk — skipped for budget/variety.",
    "bark_debris_01": "Overlaps dry_branches/dead_trunk role; skipped to stay under budget.",
}


def api_get(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def md5_of(path):
    h = hashlib.md5()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def download(url, dest, want_md5=None):
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    if os.path.exists(dest) and want_md5 and md5_of(dest) == want_md5:
        return "cached"
    req = urllib.request.Request(url, headers=UA)
    tmp = dest + ".part"
    with urllib.request.urlopen(req, timeout=300) as r, open(tmp, "wb") as f:
        for chunk in iter(lambda: r.read(1 << 20), b""):
            f.write(chunk)
    os.replace(tmp, dest)
    if want_md5:
        got = md5_of(dest)
        if got != want_md5:
            raise RuntimeError(f"MD5 MISMATCH {dest}: want {want_md5} got {got}")
    return "ok"


def main():
    slugs = sys.argv[1:] or CHOSEN
    os.makedirs(RAW, exist_ok=True)
    for slug in slugs:
        outdir = os.path.join(RAW, slug)
        files = api_get(f"https://api.polyhaven.com/files/{slug}")
        gltf = files.get("gltf") or {}
        pkg = gltf.get(RESOLUTION)
        if not pkg:
            pkg = gltf.get(sorted(gltf.keys())[0])
        main_entry = None
        for k, v in pkg.items():
            if isinstance(v, dict) and str(v.get("url", "")).endswith(".gltf"):
                main_entry = (k, v)
        if not main_entry:
            print(f"!! {slug}: no gltf main")
            continue
        key, info = main_entry
        print(f"[{slug}] main {key} {info['size']/1e6:.1f}MB md5={info['md5']}")
        # The API key is literally "gltf"; store under the real filename so the
        # importer sees a proper .gltf extension.
        dest = os.path.join(outdir, os.path.basename(info["url"]))
        download(info["url"], dest, info["md5"])
        inc = info.get("include", {})
        for rel, iv in inc.items():
            r = download(iv["url"], os.path.join(outdir, rel), iv.get("md5"))
            print(f"    {r:6} {rel}  {iv.get('size',0)/1e6:.2f}MB")
        time.sleep(0.2)
    print("DONE")


if __name__ == "__main__":
    main()
