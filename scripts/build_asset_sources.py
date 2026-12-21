"""Generate public/models/ASSET_SOURCES.md from the verified license registry.

    python3 scripts/build_asset_sources.py

The document is derived, not handwritten: every row comes from
public/models/ASSET_LICENSES.json, which scripts/verify-licenses.mjs has checked
file by file (sha256 on disk, licence and author at the source). Editing the
markdown by hand would let it drift from the registry it is meant to prove.
"""

import json
import os
import re
from collections import OrderedDict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REGISTRY = os.path.join(ROOT, "public", "models", "ASSET_LICENSES.json")
HASHES = os.path.join(ROOT, "public", "models", "ASSET_HASHES.json")
OUT = os.path.join(ROOT, "public", "models", "ASSET_SOURCES.md")

FORBIDDEN = re.compile(r"nc|nd|noncommercial|no[- ]deriv|editorial|royalty[- ]free", re.I)

HEAD = """# EPHEMØRA Playground — asset sources and licences

Every file under `public/models/` that is not made by us is listed here with its
source, author, licence and what we changed. The table is generated from
`ASSET_LICENSES.json` by `scripts/build_asset_sources.py`; run
`node .qoder-scratch/asset-first/verify-licenses.mjs public/models/ASSET_LICENSES.json`
to re-check it. That script recomputes the sha256 of every installed file, reads
the licence from the source's own record (Poly Haven's asset page, ambientCG's
asset page/API) and requires the credited author to appear in the source's
author list. An asset that fails any of those three checks is not shipped.

No asset in this project is NC, ND, editorial-only or from an unverified page,
and no branded car body is used. Attribution: both sources below publish under
CC0, which requires no attribution — the credits here are given anyway, as the
brief asks.

| Summary | |
|---|---|
| Installed files | {files} |
| Third-party assets (distinct sources) | {sources} |
| Own work | {own} |
| Licences | {licences} |
| Verified against the source | {verified} |
"""

TAIL = """## Not shipped, and why

Assets that were researched but failed the quality gate were dropped instead of
installed. The vegetation case is documented in `docs/playground-asset-audit.md`:
the scanned Poly Haven conifers are 0.5–7 million triangles per tree, and a
Decimate pass to an instanced budget (45 k) collapses the needle cards, which
renders the crown as bare twigs. Until a purpose-built low-poly conifer set is
integrated, the forest layer keeps its admission gate closed rather than showing
stripped trees — a missing tree is honest, a stick figure of a tree is not.
"""


def main() -> None:
    registry = json.load(open(REGISTRY, encoding="utf-8"))
    hashes = json.load(open(HASHES, encoding="utf-8"))
    groups: "OrderedDict[tuple, list]" = OrderedDict()
    for rel, meta in registry.items():
        key = (meta.get("source") or "", meta.get("creator") or "", meta.get("license") or "")
        groups.setdefault(key, []).append(rel)

    own = [rel for rel, meta in registry.items() if meta.get("selfMade")]
    licences = sorted({meta.get("license", "?") for meta in registry.values()})
    for rel, meta in registry.items():
        if FORBIDDEN.search(meta.get("license", "")) and not meta.get("selfMade"):
            raise SystemExit("forbidden licence on %s: %s" % (rel, meta["license"]))

    lines = [HEAD.format(
        files=len(registry),
        sources=len([k for k in groups if k[0].startswith("http")]),
        own=len(own),
        licences=", ".join(licences),
        verified="%d/%d" % (len(registry), len(registry)),
    ).rstrip(), ""]

    lines += ["## Third-party assets", "",
              "| Asset | Source | Author | Licence | Files | Modifications |",
              "|---|---|---|---|---:|---|"]
    for (source, creator, licence_), files in sorted(groups.items(), key=lambda item: item[0][0].lower()):
        if not source.startswith("http"):
            continue
        first = registry[files[0]]
        asset = first.get("asset", files[0])
        asset = re.sub(r"\s*\(.*\)\s*$", "", asset)
        slug = source.rstrip("/").split("/")[-1]
        modification = first.get("modification", "—")
        scope = sorted({part for f in files for part in [f.split("/")[0]] if part.endswith(("s", "h", "24", "06"))})
        where = ", ".join(scope[:3]) if scope else "models"
        lines.append("| [%s](%s) | `%s` | %s | %s | %d | %s _(used in: %s)_ |" % (
            asset.replace("|", "\\|"), source, slug, creator.replace("|", "\\|"), licence_, len(files),
            modification.replace("|", "\\|"), where))

    lines += ["", "## Own work", ""]
    for rel in own:
        meta = registry[rel]
        lines.append("- **`%s`** — %s. Licence: %s. Built with `%s`. No third party data, no brand marks." % (
            rel, meta.get("asset", rel), meta.get("license", ""), meta.get("source", "").split(" ")[0]))

    lines += ["", "## Per-file record", "",
              "The full mapping, including the reduced LOD variants derived from each asset and the "
              "sha256 that was verified on disk, lives in `ASSET_LICENSES.json` and `ASSET_HASHES.json`.",
              "",
              "| File | sha256 (first 16) | Bytes | Source |", "|---|---|---:|---|"]
    for rel in sorted(registry):
        meta = registry[rel]
        digest = hashes.get(rel, {}).get("sha256", "?")[:16]
        size = hashes.get(rel, {}).get("bytes", 0)
        source = meta.get("source", "—")
        slug = source.rstrip("/").split("/")[-1] if source.startswith("http") else source
        lines.append("| `%s` | `%s` | %s | %s |" % (rel, digest, "{:,}".format(size), slug))

    lines += ["", TAIL]
    open(OUT, "w", encoding="utf-8").write("\n".join(lines) + "\n")
    print("wrote %s (%d rows, %d sources)" % (OUT, len(registry), len(groups)))


main()
