#!/usr/bin/env python3
"""Fetch CC0 prop GLTFs from Poly Haven into the props raw cache.

Verifies each file against the md5 reported by https://api.polyhaven.com/files/<slug>
and downloads the *complete* gltf `include` set (the .bin and every textures/*.jpg
the .gltf references), so the .gltf in raw/<slug>/ is self-contained.

Usage:
    python3 scripts/blender/fetch_props.py <selection.json> <raw_dir>
      selection.json: {"props":[{"slug":"Barrel_01","name":"barrel_metal",...}, ...]}
      raw_dir:        target dir; writes raw_dir/<slug>/<slug>_1k.gltf (+ .bin, textures/)

Idempotent: skips a file already present with a matching md5. Exits non-zero on any
md5 mismatch or unrecoverable download so the caller fails loudly, never installs a
corrupt asset.
"""
import json
import os
import ssl
import sys
import time
import urllib.request

UA = {"User-Agent": "Mozilla/5.0 ephemora-asset-forge/1.0"}
import hashlib


def _ctx():
    return ssl.create_default_context()


def get_bytes(url, tries=4):
    last = None
    for _ in range(tries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=90, context=_ctx()) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001 - retry on any transport error
            last = e
            time.sleep(2)
    raise RuntimeError(f"download failed {url}: {last}")


def get_json(url, tries=4):
    last = None
    for _ in range(tries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=60, context=_ctx()) as r:
                return json.loads(r.read().decode())
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(2)
    raise RuntimeError(f"api failed {url}: {last}")


def md5_hex(data: bytes) -> str:
    return hashlib.md5(data).hexdigest()


def pick_gltf_variant(files):
    """Prefer 1k, else the smallest available resolution."""
    g = files.get("gltf") or {}
    for res in ("1k", "2k", "4k", "8k"):
        if res in g and g[res].get("gltf"):
            return res, g[res]["gltf"]
    raise RuntimeError("no gltf variant in files response")


def fetch_one(slug, raw_dir):
    out_dir = os.path.join(raw_dir, slug)
    os.makedirs(out_dir, exist_ok=True)
    files = get_json(f"https://api.polyhaven.com/files/{slug}")
    res, gv = pick_gltf_variant(files)
    jobs = [(gv["url"], os.path.join(out_dir, os.path.basename(gv["url"])), gv.get("md5"))]
    for rel, meta in (gv.get("include") or {}).items():
        jobs.append((meta["url"], os.path.join(out_dir, rel), meta.get("md5")))
    print(f"[{slug}] {res}: {len(jobs)} file(s)")
    for url, dest, want in jobs:
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        if os.path.exists(dest) and want:
            with open(dest, "rb") as fh:
                if md5_hex(fh.read()) == want:
                    print(f"    ok(cached) {os.path.relpath(dest, out_dir)}")
                    continue
        data = get_bytes(url)
        got = md5_hex(data)
        if want and got != want:
            raise RuntimeError(f"MD5 MISMATCH {os.path.basename(dest)}: want {want} got {got}")
        with open(dest, "wb") as fh:
            fh.write(data)
        print(f"    got {os.path.relpath(dest, out_dir)} ({len(data)} B) md5={got[:12]}")
    return {"slug": slug, "res": res, "gltf": jobs[0][1], "n_files": len(jobs)}


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(2)
    sel_path, raw_dir = sys.argv[1], sys.argv[2]
    sel = json.load(open(sel_path))
    os.makedirs(raw_dir, exist_ok=True)
    slugs = []
    seen = set()
    for p in sel["props"]:
        if p["slug"] in seen:
            continue
        seen.add(p["slug"])
        slugs.append(p["slug"])
    results, failures = [], []
    for slug in slugs:
        try:
            results.append(fetch_one(slug, raw_dir))
        except Exception as e:  # noqa: BLE001
            failures.append((slug, str(e)))
            print(f"[{slug}] FAIL {e}")
    report = {"ok": results, "fail": [{"slug": s, "error": e} for s, e in failures]}
    with open(os.path.join(raw_dir, "_fetch_report.json"), "w") as fh:
        json.dump(report, fh, indent=1)
    print(f"DONE ok={len(results)} fail={len(failures)}")
    if failures:
        sys.exit(1)


if __name__ == "__main__":
    main()
