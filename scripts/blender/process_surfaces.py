#!/usr/bin/env python3
"""Optimise and install ambientCG PBR surface sets for web delivery.

Reads <AssetId>_1K-JPG.zip from .qoder-scratch/asset-first/surfaces/raw/,
keeps only Color (sRGB), NormalGL, Roughness, AmbientOcclusion and
Displacement (only when the processed file stays <= 1 MB), recompresses to
1024 px JPEG (Color/NormalGL/Roughness/Displacement quality 82, AO quality 80;
bump to 88 for a file if 82 shows visible artefacts on inspection) and
installs into public/models/surfaces/<AssetId>/ keeping original filenames
(ground024 convention).

No colour grading: pure decode -> resize (only if > 1024 px) -> encode.
sRGB ICC profiles are carried through for the Color maps.

Writes .qoder-scratch/asset-first/surfaces/manifest.json with real measured
bytes, sha256, size and mode per installed file.

Usage: python3 scripts/blender/process_surfaces.py
"""
import hashlib
import io
import json
import zipfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / ".qoder-scratch/asset-first/surfaces/raw"
OUT_ROOT = ROOT / "public/models/surfaces"
MANIFEST = ROOT / ".qoder-scratch/asset-first/surfaces/manifest.json"

ASSETS = ["Asphalt033", "Gravel043", "Ground106", "Grass004", "Concrete030", "Rock064"]

# suffix -> quality (None = skip). Displacement handled with 1 MB cap.
KEEP = {
    "Color": 82,
    "NormalGL": 82,
    "Roughness": 82,
    "AmbientOcclusion": 80,
    "Displacement": 82,
}
MAX_PX = 1024
DISPLACEMENT_CAP = 1_000_000  # bytes, final file


def process_map(src_bytes: bytes, quality: int, tag: str) -> tuple[bytes, dict]:
    im = Image.open(io.BytesIO(src_bytes))
    im.load()
    if max(im.size) > MAX_PX:
        im = im.resize((MAX_PX, MAX_PX), Image.LANCZOS)
    buf = io.BytesIO()
    save_kw = dict(format="JPEG", quality=quality, optimize=True)
    if "icc_profile" in im.info and tag == "Color":
        save_kw["icc_profile"] = im.info["icc_profile"]
    im.save(buf, **save_kw)
    data = buf.getvalue()
    check = Image.open(io.BytesIO(data))
    info = {"bytes": len(data), "size": list(check.size), "mode": check.mode}
    return data, info


def main() -> None:
    manifest: dict[str, dict] = {}
    for asset in ASSETS:
        zpath = RAW / f"{asset}_1K-JPG.zip"
        out_dir = OUT_ROOT / asset
        out_dir.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(zpath) as zf:
            for name in sorted(zf.namelist()):
                base = Path(name).name
                if not base.startswith(f"{asset}_1K-JPG_") or not base.endswith(".jpg"):
                    continue
                suffix = base[: -len(".jpg")].split("_")[-1]
                if suffix not in KEEP:
                    continue
                data, info = process_map(zf.read(name), KEEP[suffix], suffix)
                if suffix == "Displacement" and info["bytes"] > DISPLACEMENT_CAP:
                    print(f"  skip {base}: displacement {info['bytes']:,} > 1 MB cap")
                    continue
                (out_dir / base).write_bytes(data)
                sha = hashlib.sha256(data).hexdigest()
                rel = f"surfaces/{asset}/{base}"
                manifest[rel] = {"bytes": info["bytes"], "sha256": sha,
                                 "size": info["size"], "mode": info["mode"]}
                print(f"{rel}: {info['bytes']:,} B {info['size']} {info['mode']}")
    MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n")
    total = sum(v["bytes"] for v in manifest.values())
    print(f"\n{len(manifest)} files, {total:,} bytes total ({total / 1_048_576:.2f} MiB)")


if __name__ == "__main__":
    main()
