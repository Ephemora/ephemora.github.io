"""
process_vegetation.py — EPHEMORA playground vegetation pipeline.

Runs in two modes:

1) Texture prep (plain CPython with Pillow, via the bundled runtime):
     python process_vegetation.py --prep-textures <slug> [--lod0-cap 1024]
       [--lod1-cap 512] [--jpg-quality 80]
   Re-compresses <slug>_1k.gltf textures to JPG q80 (cap 1024) in place and
   writes a 512px variant set + rewritten <slug>_lod1.gltf next to it.

2) Geometry conversion (Blender headless):
     blender -b -P scripts/blender/process_vegetation.py -- --slug <slug> \
        --category trees|undergrowth|rocks|forest \
        --lod0-tris 22000 --lod1-tris 5000 [--target-height 20.0] [--force-scale 1.0]
   Imports the raw glTF, joins, scales to real-world metres, grounds min Z=0,
   centers XY, decimates LOD0/LOD1 to triangle budgets, exports Y-up GLBs
   (textures embedded, alpha preserved) to public/models/<out-dir>/.
   Prints one machine-readable "MEASURE <json>" line per produced file plus
   scene diagnostics.

Triangle budgets per instance (game spec):
  trees  LOD0 <= 22'000 / LOD1 <= 5'000
  shrubs <= 3'000 / grass <= 800 / rocks <= 4'000 / forest objects <= 3'000
"""
import json
import math
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RAW_ROOT = os.path.join(ROOT, ".qoder-scratch", "asset-first", "vegetation", "raw")
OUT_ROOT = os.path.join(ROOT, "public", "models")

# Plausible single-object height ranges in metres per category; used to detect
# geometry-nodes scatter systems (measured bbox >> any single plant).
CATEGORY_RULES = {
    "trees":       {"max_h": 45.0, "min_h": 0.8, "target": 18.0},
    "undergrowth": {"max_h": 6.0,  "min_h": 0.02, "target": 1.0},
    "forest":      {"max_h": 6.0,  "min_h": 0.05, "target": 1.0},
    "rocks":       {"max_h": 10.0, "min_h": 0.03, "target": 1.0},
}


def _split_args():
    if "--" in sys.argv:
        return sys.argv[sys.argv.index("--") + 1:]
    # Allow plain-python invocation without the "--" separator.
    return [a for a in sys.argv[1:] if a != "--"]


# ---------------------------------------------------------------------------
# Mode 1: texture prep (Pillow)
# ---------------------------------------------------------------------------
def prep_textures(argv):
    import argparse
    from PIL import Image

    ap = argparse.ArgumentParser()
    ap.add_argument("slug")
    ap.add_argument("--lod0-cap", type=int, default=1024)
    ap.add_argument("--lod1-cap", type=int, default=512)
    ap.add_argument("--jpg-quality", type=int, default=80)
    ap.add_argument("--lod2-color-cap", type=int, default=256)
    ap.add_argument("--lod2-arm-cap", type=int, default=512)
    ap.add_argument("--small-match", default="",
                    help="comma substrings (twig/leaf/grass..): cap these at --small-cap")
    ap.add_argument("--small-cap", type=int, default=512)
    a = ap.parse_args(argv)

    d = os.path.join(RAW_ROOT, a.slug)
    tex_dir = os.path.join(d, "textures")
    lod1_dir = os.path.join(d, "textures_lod1")
    os.makedirs(lod1_dir, exist_ok=True)
    report = {"slug": a.slug, "textures": []}
    for name in sorted(os.listdir(tex_dir)):
        p = os.path.join(tex_dir, name)
        im = Image.open(p)
        w, h = im.size
        entry = {"file": name, "orig_w": w, "orig_h": h, "orig_bytes": os.path.getsize(p)}
        # LOD0: recompress in place (cap), preserving format (jpg stays jpg).
        small_subs = [s for s in a.small_match.split(",") if s]
        cap = a.lod0_cap
        if any(s in name.lower() for s in small_subs):
            cap = min(cap, a.small_cap)
        scale = min(1.0, cap / max(w, h))
        im0 = im if scale == 1.0 else im.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.LANCZOS)
        if name.lower().endswith((".jpg", ".jpeg")):
            im0.convert("RGB").save(p, "JPEG", quality=a.jpg_quality, optimize=True)
        else:
            im0.save(p)
        entry["lod0_w"], entry["lod0_h"] = im0.size
        entry["lod0_bytes"] = os.path.getsize(p)
        # LOD1: downscaled copies.
        scale1 = min(1.0, a.lod1_cap / max(w, h))
        im1 = im0 if scale1 == 1.0 else im0.resize((max(1, round(im0.size[0] * scale1)), max(1, round(im0.size[1] * scale1))), Image.LANCZOS)
        p1 = os.path.join(lod1_dir, name)
        if name.lower().endswith((".jpg", ".jpeg")):
            im1.convert("RGB").save(p1, "JPEG", quality=a.jpg_quality, optimize=True)
        else:
            im1.save(p1)
        entry["lod1_w"], entry["lod1_h"] = im1.size
        entry["lod1_bytes"] = os.path.getsize(p1)
        # LOD2: color <=256, arm/normal <=512 (far-distance set).
        cap2 = a.lod2_arm_cap
        if any(s in name.lower() for s in ("diff", "albedo", "basecolor", "color")):
            cap2 = a.lod2_color_cap
        scale2 = min(scale1, cap2 / max(w, h))
        im2 = im1 if scale2 == scale1 else im1.resize(
            (max(1, round(im1.size[0] * scale2 / scale1)),
             max(1, round(im1.size[1] * scale2 / scale1))), Image.LANCZOS)
        lod2_dir = os.path.join(d, "textures_lod2")
        os.makedirs(lod2_dir, exist_ok=True)
        p2 = os.path.join(lod2_dir, name)
        if name.lower().endswith((".jpg", ".jpeg")):
            im2.convert("RGB").save(p2, "JPEG", quality=a.jpg_quality, optimize=True)
        else:
            im2.save(p2)
        entry["lod2_w"], entry["lod2_h"] = im2.size
        entry["lod2_bytes"] = os.path.getsize(p2)
        report["textures"].append(entry)

    # Rewrite the .gltf to point at the 512px set for LOD1 exports.
    gltf_name = f"{a.slug}_1k.gltf"
    src = os.path.join(d, gltf_name)
    if os.path.exists(src):
        data = json.load(open(src))
        for t in data.get("textures", []):
            for key in ("source",):
                pass
        for img in data.get("images", []):
            uri = img.get("uri", "")
            img["uri"] = uri.replace("textures/", "textures_lod1/")
        json.dump(data, open(os.path.join(d, f"{a.slug}_lod1.gltf"), "w"))
    print("TEXTUREPREP " + json.dumps(report))


# ---------------------------------------------------------------------------
# Mode 2: Blender geometry conversion
# ---------------------------------------------------------------------------
def run_blender(argv):
    import argparse
    import bpy
    import bmesh
    from mathutils import Vector

    ap = argparse.ArgumentParser()
    ap.add_argument("--slug", required=True)
    ap.add_argument("--category", required=True, choices=list(CATEGORY_RULES))
    ap.add_argument("--out-dir", default=None, help="public/models/<dir> segment")
    ap.add_argument("--lod0-tris", type=int, required=True)
    ap.add_argument("--lod1-tris", type=int, required=True)
    ap.add_argument("--lod2-tris", type=int, default=0,
                    help="export third LOD level (trees: 400)")
    ap.add_argument("--target-height", type=float, default=None)
    ap.add_argument("--force-scale", type=float, default=None)
    ap.add_argument("--variant", default=None, help="comma-separated name substrings")
    ap.add_argument("--only", action="store_true",
                    help="delete non-chosen variants and save slim glb next to the source")
    ap.add_argument("--min-h", type=float, default=None)
    ap.add_argument("--max-h", type=float, default=None)
    ap.add_argument("--no-normal", action="store_true",
                    help="drop normal-map links (blades/tiny props: texture budget)")
    ap.add_argument("--image-format", default="AUTO",
                    choices=["AUTO", "JPEG", "WEBP", "KTX2"],
                    help="glTF exporter image format (WEBP for alpha-heavy props)")
    ap.add_argument("--gltf", default=None, help="override input gltf path")
    a = ap.parse_args(argv)

    def log(obj):
        print("MEASURE " + json.dumps(obj, default=str), flush=True)

    d = os.path.join(RAW_ROOT, a.slug)
    gltf = a.gltf or os.path.join(d, f"{a.slug}_1k.gltf")

    def clean_scene():
        bpy.ops.object.select_all(action="SELECT")
        bpy.ops.object.delete(use_global=False)
        for block in (bpy.data.meshes, bpy.data.materials, bpy.data.textures,
                      bpy.data.images, bpy.data.lights, bpy.data.cameras):
            for b in list(block):
                if b.users == 0:
                    block.remove(b)

    def import_gltf(path):
        clean_scene()
        bpy.ops.import_scene.gltf(filepath=path)
        return [o for o in bpy.context.scene.objects if o.type == "MESH"]

    def mesh_objs():
        return [o for o in bpy.context.scene.objects if o.type == "MESH"]

    def tris_all():
        return sum(tri_count(o) for o in mesh_objs())

    def sil_total():
        xz = xy = 0.0
        for o in mesh_objs():
            a_, b_ = silhouette_areas(o)
            xz = max(xz, a_)
            xy = max(xy, b_)
        return (round(xz, 3), round(xy, 3))

    def tri_count(obj):
        me = obj.data
        return sum(len(p.vertices) - 2 for p in me.polygons)

    def world_bounds(objs):
        mins = Vector((1e18, 1e18, 1e18))
        maxs = Vector((-1e18, -1e18, -1e18))
        for o in objs:
            for c in o.bound_box:
                w = o.matrix_world @ Vector(c)
                mins = Vector(map(min, mins, w))
                maxs = Vector(map(max, maxs, w))
        return mins, maxs

    def largest_component_dims(objs):
        """Bbox + tri count of the largest connected component (single pass)."""
        best = None
        best_tris = -1
        for o in objs:
            bm = bmesh.new()
            bm.from_mesh(o.data)
            bm.verts.ensure_lookup_table()
            bm.edges.ensure_lookup_table()
            parent = list(range(len(bm.verts)))

            def find(i):
                r = i
                while parent[r] != r:
                    r = parent[r]
                while parent[i] != r:
                    parent[i], i = r, parent[i]
                return r

            for e in bm.edges:
                a, b = find(e.verts[0].index), find(e.verts[1].index)
                if a != b:
                    parent[b] = a
            mins = {}
            maxs = {}
            counts = {}
            for v in bm.verts:
                r = find(v.index)
                c = v.co
                if r in mins:
                    m1 = mins[r]
                    m2 = maxs[r]
                    mins[r] = Vector((min(m1.x, c.x), min(m1.y, c.y), min(m1.z, c.z)))
                    maxs[r] = Vector((max(m2.x, c.x), max(m2.y, c.y), max(m2.z, c.z)))
                else:
                    mins[r] = Vector(c)
                    maxs[r] = Vector(c)
            for f in bm.faces:
                r = find(f.verts[0].index)
                counts[r] = counts.get(r, 0) + len(f.verts) - 2
            bm.free()
            for r, t in counts.items():
                if t > best_tris:
                    d = maxs[r] - mins[r]
                    best_tris, best = t, (d.x, d.y, d.z)
        return best, best_tris

    # ---- import & measure -------------------------------------------------
    meshes = import_gltf(gltf)
    if not meshes:
        raise RuntimeError(f"no meshes imported from {gltf}")
    before_mins, before_maxs = world_bounds(meshes)
    before_dims = before_maxs - before_mins
    comp_dims, comp_tris = largest_component_dims(meshes)
    before_tris = sum(tri_count(o) for o in meshes)
    n_mats = sorted({m.name for o in meshes for m in o.data.materials if m})
    rule = CATEGORY_RULES[a.category]

    # ---- variant selection --------------------------------------------------
    # Poly Haven ships multi-variant sheets (a/b/c, tiny..tall). One named
    # variant = one game instance. Pick variants matching --variant substrings,
    # else the single richest (highest tri) variant.
    variant_info = []
    for o in meshes:
        ms, mMs = world_bounds([o])
        variant_info.append({"name": o.name, "tris": tri_count(o),
                             "dims": [round(v, 3) for v in (mMs - ms)]})
    if len(meshes) > 1:
        # A Poly Haven sheet holds N independent variant trees (a/b/c) or
        # size steps in ONE gltf. One game instance = ONE variant, so the
        # others must be deleted from the SCENE, not just unmeasured.
        def _is_variant_set(objs):
            # True only if every object name has the same tokens except one
            # that looks like a variant token (single letter or size word).
            # Real part names (trunk/roots/leaves) never match -> kept whole.
            import re
            VTOK = set("abcdefghijklmnopqrstuvwxyz") | {
                "tiny", "small", "medium", "large", "tall", "short", "big"}
            keys = set()
            for o in objs:
                toks = [t for t in re.split(r"[_\s]+", o.name.lower()) if t]
                toks = [t for t in toks if t not in {"lod0", "lod1", "lod2"}]
                vt = [i for i, t in enumerate(toks) if t in VTOK]
                if len(vt) != 1:
                    return False
                key = tuple(t for i, t in enumerate(toks) if i != vt[0])
                keys.add(key)
            return len(objs) > 1 and len(keys) == 1

        if a.variant:
            subs = [v for v in a.variant.split(",") if v]
            chosen = [o for o in meshes if any(s.lower() in o.name.lower() for s in subs)]
            if not chosen:
                raise RuntimeError(f"--variant {a.variant} matched no mesh of {[o.name for o in meshes]}")
        elif _is_variant_set(meshes):
            chosen = [max(meshes, key=tri_count)]
        else:
            chosen = meshes  # genuinely separate parts (e.g. roots+stump): keep all
        if len(chosen) < len(meshes):
            drop = [o for o in meshes if o not in chosen]
            bpy.ops.object.select_all(action="DESELECT")
            for o in drop:
                o.select_set(True)
            bpy.context.view_layer.objects.active = drop[0]
            bpy.ops.object.delete(use_global=False)
        meshes = chosen
    comp_dims = None  # measured on the chosen variant below
    chosen_dims = None
    if len(meshes) == 1:
        ms, mMs = world_bounds(meshes)
        chosen_dims = mMs - ms
        comp_dims = tuple(chosen_dims)
    else:
        comp_dims = tuple(world_bounds(meshes)[1] - world_bounds(meshes)[0])
    comp_dims = tuple(comp_dims)
    if a.only:
        bpy.ops.object.select_all(action="DESELECT")
        for o in meshes:
            o.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.delete(use_global=False)
        for o in list(bpy.context.scene.objects):
            if o.type in {"LIGHT", "CAMERA"}:
                bpy.data.objects.remove(o, do_unlink=True)
        slim = os.path.join(d, f"{a.slug}_slim.glb")
        os.makedirs(d, exist_ok=True)
        bpy.ops.object.select_all(action="DESELECT")
        for o in meshes:
            o.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.export_scene.gltf(filepath=slim, export_format="GLB",
                                  use_selection=True, export_apply=True,
                                  export_yup=False, export_materials="EXPORT",
                                  export_image_format="AUTO")
        log({"slug": a.slug, "stage": "slim_export", "kept": [o.name for o in meshes],
             "path": slim, "bytes": os.path.getsize(slim)})
        return

    diag = {"slug": a.slug, "stage": "imported", "objects": len(meshes),
            "tris": before_tris, "dims_xyz_m": [round(v, 3) for v in before_dims],
            "variants": variant_info,
            "chosen": [o.name for o in meshes],
            "largest_component_tris": comp_tris,
            "largest_component_dims_xyz": [round(v, 3) for v in comp_dims] if comp_dims else None,
            "materials": n_mats}

    # ---- real-world scale ---------------------------------------------------
    # Chosen variant should measure real-world size. If its height falls
    # outside the category's plausible band, rescale into it.
    scale = 1.0
    scale_reason = "identity (authors publish real-world scale)"
    h = comp_dims[2] if comp_dims else 0.0
    lo = a.min_h if a.min_h is not None else rule["min_h"]
    hi = a.max_h if a.max_h is not None else rule["max_h"]
    if h < lo or h > hi:
        th = a.target_height or rule["target"]
        if h <= 0:
            scale = 1.0
            scale_reason = "degenerate height; identity"
        else:
            new_h = min(max(h, lo), hi)
            if new_h != min(max(th, lo), hi) and a.target_height:
                new_h = a.target_height
            scale = new_h / h
            scale_reason = (f"variant height {h:.2f}m outside plausible band "
                            f"[{lo},{hi}]m; scaled to {new_h:.2f}m")
    diag["scale"] = round(scale, 5)
    diag["scale_reason"] = scale_reason

    # ---- join --------------------------------------------------------------
    if a.no_normal:
        for o in meshes:
            for slot in o.material_slots:
                mat = slot.material
                if mat and mat.use_nodes:
                    t = mat.node_tree
                    bsdf = next((n for n in t.nodes if n.type == "BSDF_PRINCIPLED"), None)
                    if bsdf and bsdf.inputs["Normal"].links:
                        t.links.remove(bsdf.inputs["Normal"].links[0])
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.object
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # ---- apply real-world scale ---------------------------------------------
    if scale != 1.0:
        obj.scale = (scale, scale, scale)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    # ---- ground & center ----------------------------------------------------
    mins, maxs = world_bounds([obj])
    obj.location.x -= (mins.x + maxs.x) / 2
    obj.location.y -= (mins.y + maxs.y) / 2
    obj.location.z -= mins.z
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
    mins, maxs = world_bounds([obj])
    final_dims = maxs - mins

    def silhouette_areas(o):
        """Projected bbox areas XZ (front) and XY (top) — silhouette proxy."""
        vs = [o.matrix_world @ v.co for v in o.data.vertices]
        if not vs:
            return (0.0, 0.0)
        xz = (max(v.z for v in vs) - min(v.z for v in vs)) * (max(v.x for v in vs) - min(v.x for v in vs))
        xy = (max(v.y for v in vs) - min(v.y for v in vs)) * (max(v.x for v in vs) - min(v.x for v in vs))
        return (round(xz, 3), round(xy, 3))

    sil_before = silhouette_areas(obj)

    # ---- clean duplicated verts (photogrammetry imports are doubled) --------
    # Doubled vertices make every edge non-manifold, which blocks Decimate's
    # collapse (plateaus around 40%). Weld co-duplicates; UVs are per-loop so
    # they survive.
    before_weld = len(obj.data.vertices)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    try:
        bpy.ops.mesh.remove_doubles(threshold=1e-5)
    except Exception:
        pass
    bpy.ops.object.mode_set(mode="OBJECT")
    diag["welded"] = f"{before_weld} -> {len(obj.data.vertices)} verts"

    # ---- LOD export ----------------------------------------------------------
    def simplify_metal_rough(obj):
        """The glTF importer wires ORM/ARM maps through Separate Color (+Math),
        which makes the exporter re-composite the metallicRoughness texture to
        lossless PNG. The ARM file already carries glTF's channel layout
        (G=roughness, B=metallic), so connect it directly to both scalar
        sockets and the exporter embeds the JPEG verbatim."""
        for _ob in (obj if isinstance(obj, list) else [obj]):
         for slot in _ob.material_slots:
            mat = slot.material
            if not mat or not mat.use_nodes:
                continue
            t = mat.node_tree
            bsdf = next((n for n in t.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if not bsdf:
                continue
            def trace_image(skt):
                link = skt.links[0] if skt.links else None
                hops = 0
                while link and hops < 4:
                    n = link.from_node
                    if n.type == "TEX_IMAGE" and n.image:
                        return n, None
                    if n.type in {"SEPARATE_COLOR", "MATH", "RGB", "COMBINE_COLOR", "VALTORGB"}:
                        link = n.inputs[0].links[0] if n.inputs and n.inputs[0].links else None
                        hops += 1
                        continue
                    return None, None
                return None, None
            for socket_name in ("Roughness", "Metallic"):
                skt = bsdf.inputs.get(socket_name)
                if skt is None or not skt.links:
                    continue
                node, _ = trace_image(skt)
                if node:
                    t.links.new(node.outputs["Color"], skt)

    def wire_alpha_masks(objs):
        """The 1k glTF packages carry BLEND/MASK materials but NO alpha
        channel in the 1k diffuse textures; Poly Haven ships the cutout as a
        separate gray-scale *_alpha/*_mask texture. Bind it to BSDF Alpha and
        use HASHED blend so the glTF export gets alphaMode MASK + cutoff."""
        tex_dir = os.path.join(d, "textures")
        files = os.listdir(tex_dir) if os.path.isdir(tex_dir) else []
        done = set()
        for _ob in (objs if isinstance(objs, list) else [objs]):
            for slot in _ob.material_slots:
                mat = slot.material
                if not mat or not mat.use_nodes or mat.name in done:
                    continue
                bsdf = next((n for n in mat.node_tree.nodes
                             if n.type == "BSDF_PRINCIPLED"), None)
                if not bsdf:
                    continue
                alpha_skt = bsdf.inputs.get("Alpha")
                if alpha_skt is None or alpha_skt.links:
                    continue
                base = mat.name.lower()
                if base.startswith(a.slug.lower() + "_"):
                    base = base[len(a.slug) + 1:]
                cands = []
                for stem in (f"{a.slug}_{base}_alpha", f"{a.slug}_{base}_mask",
                             f"{a.slug}_{base}_opacity",
                             f"{a.slug}_twigs_alpha", f"{a.slug}_twig_alpha",
                             f"{a.slug}_leaves_alpha",
                             f"{a.slug}_alpha", f"{a.slug}_mask"):
                    cands += [f for f in files if f.lower().startswith(stem.lower() + "_1k.")]
                if not cands:
                    continue
                fresh = bpy.data.images.load(os.path.join(tex_dir, sorted(cands)[0]),
                                             check_existing=False)
                fresh.colorspace_settings.name = "Non-Color"
                if fresh.packed_file:
                    fresh.packed_file = None
                node = mat.node_tree.nodes.new("ShaderNodeTexImage")
                node.image = fresh
                node.location = (-600, -400)
                mat.node_tree.links.new(node.outputs["Color"], alpha_skt)
                try:
                    mat.blend_method = "HASHED"
                    mat.alpha_threshold = 0.4
                except (AttributeError, TypeError):
                    pass
                done.add(mat.name)
                print(f"  alpha-mask {mat.name} <- {sorted(cands)[0]}", flush=True)

    def ensure_disk_backed(obj, tex_dir):
        """Point every material's images at our prepared on-disk JPG/PNG files
        and mark them clean so the glTF exporter embeds the file bytes verbatim
        (copy path) instead of re-encoding non-colour maps to lossless PNG."""
        for _ob in (obj if isinstance(obj, list) else [obj]):
         for slot in _ob.material_slots:
            mat = slot.material
            if not mat or not mat.use_nodes:
                continue
            for node in mat.node_tree.nodes:
                if node.type != "TEX_IMAGE" or not node.image:
                    continue
                img = node.image
                cand = os.path.join(tex_dir, os.path.basename(img.filepath or img.name))
                if not os.path.exists(cand):
                    # fall back: match by material-prefixed name
                    match = [f for f in os.listdir(tex_dir)
                             if os.path.splitext(f)[0].startswith(os.path.splitext(img.name)[0][:len(img.name) - 4])]
                    if match:
                        cand = os.path.join(tex_dir, sorted(match)[0])
                if os.path.exists(cand):
                    orig_cs = img.colorspace_settings.name
                    try:
                        fresh = bpy.data.images.load(cand, check_existing=False)
                        fresh.colorspace_settings.name = orig_cs
                        # Unpack: the glTF importer packs images, and the
                        # exporter re-encodes packed data to lossless PNG even
                        # for clean JPEG files. Dropping the packed blob lets
                        # the exporter embed the on-disk JPG bytes verbatim.
                        if fresh.packed_file:
                            fresh.packed_file = None
                        node.image = fresh
                        print(f"  imgswap {img.name} -> {os.path.basename(cand)} "
                              f"packed={bool(fresh.packed_file)} dirty={fresh.is_dirty} "
                              f"source={fresh.source}", flush=True)
                    except Exception as e:
                        print(f"  image rebind failed for {img.name}: {e}", flush=True)

    # Authoritative FOLIAGE-vs-SOLID classification.
    #
    # glTF alphaMode and Blender blend_method are both unreliable here:
    # pine_tree_01 needles are marked OPAQUE but are sheet clusters that
    # collapse-decimate to bare sticks (the "kahle Aeste" bug). The robust
    # signal is GEOMETRY: foliage is the material that holds the bulk of an
    # object's triangles AND consists of many small connected components
    # (individual cards/needles/leaves/blades). Solids (trunk/bark/branches,
    # and rocks) are either a small tri-share or a few large shells.
    card_mat_names = set()  # additive metadata evidence (BLEND/MASK)
    _gltf_json = os.path.join(d, f"{a.slug}_1k.gltf")
    if os.path.exists(_gltf_json):
        try:
            _j = json.load(open(_gltf_json))
            for _m in _j.get("materials", []):
                if _m.get("alphaMode", "OPAQUE") in ("BLEND", "MASK"):
                    card_mat_names.add(_m.get("name", ""))
        except Exception:
            pass

    _foliage_cache = {}

    def classify_foliage(obj):
        """Set of material indices on `obj` that are foliage / alpha-cards."""
        key = (obj.data.name, len(obj.data.polygons), len(obj.data.materials))
        cached = _foliage_cache.get(key)
        if cached is not None:
            return set(cached)
        me = obj.data
        total = max(1, sum(len(p.vertices) - 2 for p in me.polygons))
        # per-material tri totals
        mat_tris = {}
        for p in me.polygons:
            mat_tris[p.material_index] = mat_tris.get(p.material_index, 0) + (len(p.vertices) - 2)
        # connected components, each assigned to its dominant material
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.verts.ensure_lookup_table()
        parent = list(range(len(bm.verts)))

        def find(i):
            r = i
            while parent[r] != r:
                r = parent[r]
            while parent[i] != r:
                parent[i], i = r, parent[i]
            return r

        for e in bm.edges:
            a, b = find(e.verts[0].index), find(e.verts[1].index)
            if a != b:
                parent[b] = a
        comp = {}
        for f in bm.faces:
            r = find(f.verts[0].index)
            dd = comp.setdefault(r, {"t": 0, "m": {}})
            t = len(f.verts) - 2
            dd["t"] += t
            dd["m"][f.material_index] = dd["m"].get(f.material_index, 0) + t
        bm.free()
        per_mat = {}
        for dd in comp.values():
            mi = max(dd["m"], key=dd["m"].get)
            per_mat.setdefault(mi, []).append(dd["t"])
        foliage = set()
        for mi in range(len(obj.material_slots)):
            mat = obj.material_slots[mi].material
            name = mat.name if mat else ""
            sizes = per_mat.get(mi, [])
            share = mat_tris.get(mi, 0) / total
            if name in card_mat_names:
                foliage.add(mi)
                continue
            if sizes and share >= 0.5 and len(sizes) >= 30:
                sizes.sort()
                med = sizes[len(sizes) // 2]
                if med <= 128:
                    foliage.add(mi)
        _foliage_cache[key] = set(foliage)
        return set(foliage)

    def is_card_material(mat):
        # kept only for any legacy callers; geometry classifier is authoritative
        return bool(mat) and mat.name in card_mat_names

    def thin_shells(obj, card_idx, keep_frac, cell=0.4):
        """Reduce shell-based geometry (foliage cards, branch sheets) to
        keep_frac * current card triangles while KEEPING THE SILHOUETTE:
        shells are grouped into a spatial grid; every cluster keeps at least
        one shell (coverage) and the remaining budget is filled round-robin
        across clusters (uniform density). Deterministic (md5 order)."""
        import hashlib
        me = obj.data
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.verts.ensure_lookup_table()
        parent = list(range(len(bm.verts)))

        def find(i):
            r = i
            while parent[r] != r:
                r = parent[r]
            while parent[i] != r:
                parent[i], i = r, parent[i]
            return r

        for e in bm.edges:
            a, b = find(e.verts[0].index), find(e.verts[1].index)
            if a != b:
                parent[b] = a
        shells = {}
        for f in bm.faces:
            if f.material_index not in card_idx:
                continue
            r = find(f.verts[0].index)
            sh = shells.setdefault((f.material_index, r), {"f": [], "t": 0, "c": None})
            sh["f"].append(f)
            sh["t"] += len(f.verts) - 2
            if sh["c"] is None:
                sh["c"] = f.verts[0].co
        card_total = sum(sh["t"] for sh in shells.values())
        to_del = []

        def hkey(key):
            return hashlib.md5(f"{obj.name}:{key[0]}:{key[1]}".encode()).hexdigest()

        if keep_frac >= 0:
            budget = card_total * keep_frac
            big = max(1200.0, budget * 0.25)
            pts = [sh["c"] for sh in shells.values()]
            if not pts:
                bm.free()
                return 0
            xs = [p.x for p in pts]
            ys = [p.y for p in pts]
            zs = [p.z for p in pts]
            diag = max(max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs), 0.3)
            cell = max(diag / 16.0, 0.05)
            avg_card = card_total / max(1, len(shells))

            def clusterize(csz):
                cl = {}
                for key, sh in shells.items():
                    if sh["t"] > big:
                        continue
                    c = sh["c"]
                    cl.setdefault((key[0], round(c.x / csz), round(c.y / csz),
                                   round(c.z / csz)), []).append((key, sh))
                return cl

            clusters = clusterize(cell)
            while clusters and len(clusters) * 2 > budget and cell < diag:
                cell *= 1.4
                clusters = clusterize(cell)
            kept = 0
            keep_keys = set()
            # pass 1: one shell per cluster (silhouette coverage)
            for ck in sorted(clusters, key=lambda k: hashlib.md5(str(k).encode()).hexdigest()):
                members = sorted(clusters[ck], key=lambda ms: hkey(ms[0]))
                _k, sh = members[0]
                keep_keys.add(_k)
                kept += sh["t"]
            # pass 2: round-robin extras until budget
            progressed = True
            while progressed and kept < budget:
                progressed = False
                for ck in sorted(clusters, key=lambda k: hashlib.md5(str(k).encode()).hexdigest()):
                    if kept >= budget:
                        break
                    pool = [ms for ms in sorted(clusters[ck], key=lambda ms: hkey(ms[0]))
                            if ms[0] not in keep_keys]
                    if pool:
                        _k, sh = pool[0]
                        keep_keys.add(_k)
                        kept += sh["t"]
                        progressed = True
            for key, sh in shells.items():
                if key not in keep_keys:
                    to_del.extend(sh["f"])
            if kept == 0:  # never wipe everything: keep biggest small shell
                cands = sorted(((sh["t"], k) for k, sh in shells.items() if sh["t"] <= big))
                if cands:
                    keep_one = cands[-1][1]
                    to_del = [f for k, sh in shells.items() if k != keep_one for f in sh["f"]]
        else:
            clusters = {}
            for key, sh in shells.items():
                c = sh["c"]
                ck = (key[0], round(c.x / cell), round(c.y / cell), round(c.z / cell))
                clusters.setdefault(ck, []).append((key, sh))
            for ck, members in clusters.items():
                order = sorted(members, key=lambda ms: hkey(ms[0]))
                for _key, sh in order[1:]:
                    to_del.extend(sh["f"])
        if to_del:
            bmesh.ops.delete(bm, geom=to_del, context="FACES_ONLY")
        loose = [v for v in bm.verts if not v.link_faces]
        if loose:
            bmesh.ops.delete(bm, geom=loose, context="VERTS")
        bm.to_mesh(me)
        bm.free()
        me.update()
        return len(to_del)

    def apply_decimate(o, ratio):
        m = o.modifiers.new("dec", "DECIMATE")
        m.decimate_type = "COLLAPSE"
        m.use_collapse_triangulate = True
        m.ratio = max(0.0, min(1.0, ratio))
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier=m.name)

    def split_card_buckets():
        """Turn every mesh object into pure opaque and/or pure card objects."""
        coll = bpy.context.scene.collection
        new_objs = []
        for o in list(mesh_objs()):
            card_idx = classify_foliage(o)
            if not card_idx:
                new_objs.append((o, "opaq"))
                continue
            has_opaque = any(p.material_index not in card_idx
                             for p in o.data.polygons)
            if not has_opaque:
                new_objs.append((o, "card"))
                continue
            for kind, keep_card in (("opaq", False), ("card", True)):
                dup = o.copy()
                dup.data = o.data.copy()
                dup.name = o.name + "_" + kind
                coll.objects.link(dup)
                bm = bmesh.new()
                bm.from_mesh(dup.data)
                rm = [f for f in bm.faces
                      if (f.material_index in card_idx) != keep_card]
                if rm:
                    bmesh.ops.delete(bm, geom=rm, context="FACES_ONLY")
                bm.to_mesh(dup.data)
                bm.free()
                if tri_count(dup) > 0:
                    new_objs.append((dup, kind))
                else:
                    bpy.data.objects.remove(dup, do_unlink=True)
            bpy.data.objects.remove(o, do_unlink=True)
        return new_objs

    def reduce_all(target):
        """LOD reduction to <=target triangles scene-wide: decimate solids,
        greedy-shell-thin cards; plateau cleanup by thinning everything."""
        cur = tris_all()
        if cur <= target:
            return
        buckets = split_card_buckets()
        opaqued = [o for o, k in buckets if k == "opaq" and tri_count(o) > 0]
        cards = [o for o, k in buckets if k == "card" and tri_count(o) > 0]
        op_tris = sum(tri_count(o) for o in opaqued)
        card_tris = sum(tri_count(o) for o in cards)
        if cards and op_tris:
            op_budget = min(op_tris, max(40, int(target * 0.15)))
        elif op_tris:
            op_budget = min(op_tris, target)
        else:
            op_budget = 0
        for o in opaqued:
            apply_decimate(o, op_budget / max(1, op_tris))
        cur_op = sum(tri_count(o) for o in opaqued)
        card_budget = max(200, target - cur_op)
        for o in cards:
            t = tri_count(o)
            if t > 0 and card_tris > 0:
                thin_shells(o, set(range(len(o.material_slots))),
                            min(1.0, card_budget / max(1, card_tris)))
        total = tris_all()
        if total > target:
            # plateau cleanup: uniform shell thinning across everything
            frac = max(0.0, min(1.0, target / total))
            for o in mesh_objs():
                if tri_count(o) > 0:
                    thin_shells(o, set(range(len(o.material_slots))), frac)
        total = tris_all()
        if total > target * 1.25:  # last resort collapse
            for o in mesh_objs():
                if tri_count(o) > 0:
                    apply_decimate(o, max(0.0, target / total))

    def tri_count_from_mesh(me):
        return sum(len(p.vertices) - 2 for p in me.polygons)

    def export_glb(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        # Keep non-colour data maps (normals/ARM) as JPEG instead of the
        # exporter's lossless-PNG default; alpha maps still go to PNG (AUTO).
        ri = bpy.context.scene.render.image_settings
        ri.file_format = "JPEG"
        ri.quality = 80
        bpy.ops.object.select_all(action="DESELECT")
        mos = mesh_objs()
        for _o in mos:
            _o.select_set(True)
        bpy.context.view_layer.objects.active = mos[0]
        # remove any imported lights/cameras so they cannot be exported
        for o in list(bpy.context.scene.objects):
            if o.type in {"LIGHT", "CAMERA"}:
                bpy.data.objects.remove(o, do_unlink=True)
        bpy.ops.export_scene.gltf(filepath=path, export_format="GLB",
                                  use_selection=True, export_apply=True,
                                  export_yup=True, export_tangents=True,
                                  export_extras=False, export_materials="EXPORT",
                                  export_image_format=a.image_format)

    def patch_glb_double_sided(path):
        """Ensure alpha-card materials render both faces in three.js
        (glTFLoader defaults to FrontSide when doubleSided is absent)."""
        import struct as _struct
        data = bytearray(open(path, "rb").read())
        ln = _struct.unpack("<I", data[12:16])[0]
        j = json.loads(bytes(data[20:20 + ln]))
        changed = False
        for m in j.get("materials", []):
            if m.get("alphaMode", "OPAQUE") != "OPAQUE" and not m.get("doubleSided"):
                m["doubleSided"] = True
                changed = True
        if not changed:
            return
        blob = json.dumps(j, separators=(",", ":")).encode()
        blob += b" " * ((4 - len(blob) % 4) % 4)
        out = data[:12] + _struct.pack("<I", len(blob)) + b"JSON" + blob + data[20 + ln:]
        open(path, "wb").write(out)

    def glb_report(path):
        import struct as _struct
        data = open(path, "rb").read()
        ln = _struct.unpack("<I", data[12:16])[0]
        j = json.loads(bytes(data[20:20 + ln]))
        mats = []
        for m in j.get("materials", []):
            pbr = m.get("pbrMetallicRoughness", {})
            mats.append({"name": m.get("name"), "alphaMode": m.get("alphaMode", "OPAQUE"),
                         "doubleSided": bool(m.get("doubleSided", False)),
                         "baseColor": bool(pbr.get("baseColorTexture")),
                         "mr": bool(pbr.get("metallicRoughnessTexture")),
                         "normal": bool(m.get("normalTexture"))})
        imgs = [(im.get("mimeType"), j["bufferViews"][im["bufferView"]]["byteLength"])
                for im in j.get("images", []) if "bufferView" in im]
        tris = sum(a.get("count", 0) // 3 for a in j.get("accessors", [])
                   if a.get("type") == "SCALAR" and a.get("componentType") in (5123, 5125))
        return {"materials": mats, "images": imgs, "glb_index_tris": tris}

    def render_check(path, png):
        """Re-import the exported LOD0 GLB and render it; near-black output
        means alpha/normal/textures were lost."""
        clean_scene()
        objs = import_gltf(path)
        if not objs:
            return {"error": "glb has no meshes"}
        mn, mx = world_bounds(objs)
        center = (mn + mx) / 2
        diag = max((mx - mn).length, 1e-3)
        world = bpy.data.worlds.new("chk")
        bpy.context.scene.world = world
        world.use_nodes = True
        bg = world.node_tree.nodes.get("Background")
        bg.inputs[0].default_value = (0.35, 0.35, 0.35, 1)
        sd = bpy.data.lights.new("sun", "SUN")
        sd.energy = 4.0
        sun = bpy.data.objects.new("sun", sd)
        bpy.context.collection.objects.link(sun)
        sun.rotation_euler = (0.9, 0.35, 0.7)
        cd = bpy.data.cameras.new("cam")
        cam = bpy.data.objects.new("cam", cd)
        bpy.context.collection.objects.link(cam)
        import mathutils
        cam.location = center + mathutils.Vector((1.3, -1.3, 0.75)).normalized() * diag * 1.5
        cd.lens = 50
        direction = center - cam.location
        cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        bpy.context.scene.camera = cam
        sc = bpy.context.scene
        for eng in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT", "BLENDER_WORKBENCH"):
            try:
                sc.render.engine = eng
                break
            except TypeError:
                continue
        if sc.render.engine == "BLENDER_WORKBENCH":
            sc.display.shading.color_type = "MATERIAL"
            sc.display.shading.light = "STUDIO"
        sc.render.resolution_x = sc.render.resolution_y = 640
        sc.render.image_settings.file_format = "PNG"
        os.makedirs(os.path.dirname(png), exist_ok=True)
        sc.render.filepath = png
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(png)
        px = list(img.pixels[:])
        n = len(px) // 4
        lum = [(0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2]) for i in range(n)]
        alpha_frac = sum(1 for i in range(n) if px[i * 4 + 3] < 0.5) / n
        mean = sum(lum) / n
        stat = {"png": png, "mean_lum": round(mean, 4),
                "max_lum": round(max(lum), 4), "transparent_frac": round(alpha_frac, 3),
                "suspect_black": mean < 0.02}
        bpy.data.images.remove(img)
        return stat

    out_dir = a.out_dir or {"trees": "trees", "undergrowth": "undergrowth",
                            "rocks": "rocks", "forest": "undergrowth"}[a.category]

    # LOD0
    wire_alpha_masks(mesh_objs())
    reduce_all(a.lod0_tris)
    sil_lod0 = sil_total()
    simplify_metal_rough(mesh_objs())
    ensure_disk_backed(mesh_objs(), os.path.join(d, "textures"))
    lod0_path = os.path.join(OUT_ROOT, out_dir, f"{a.slug}_lod0.glb")
    export_glb(lod0_path)
    patch_glb_double_sided(lod0_path)
    g0 = glb_report(lod0_path)
    log({"slug": a.slug, "lod": 0, "path": os.path.relpath(lod0_path, ROOT),
         "bytes": os.path.getsize(lod0_path), "tris": tris_all(),
         "dims_xyz_m": [round(v, 3) for v in final_dims],
         "height_m": round(final_dims.z, 3),
         "silhouette_xz_xy": sil_lod0, "materials": n_mats,
         "glb": g0,
         "scale": diag["scale"], "scale_reason": scale_reason,
         "imported_tris": before_tris,
         "imported_dims": [round(v, 3) for v in before_dims],
         "largest_component_dims": diag["largest_component_dims_xyz"]})

    # LOD1
    reduce_all(a.lod1_tris)
    sil_lod1 = sil_total()
    lod1_tex = os.path.join(d, "textures_lod1")
    if os.path.isdir(lod1_tex):
        ensure_disk_backed(mesh_objs(), lod1_tex)
    lod1_path = os.path.join(OUT_ROOT, out_dir, f"{a.slug}_lod1.glb")
    export_glb(lod1_path)
    patch_glb_double_sided(lod1_path)
    g1 = glb_report(lod1_path)
    log({"slug": a.slug, "lod": 1, "path": os.path.relpath(lod1_path, ROOT),
         "bytes": os.path.getsize(lod1_path), "tris": tris_all(),
         "dims_xyz_m": [round(v, 3) for v in final_dims],
         "height_m": round(final_dims.z, 3),
         "silhouette_xz_xy": sil_lod1, "glb": g1})

    # LOD2 (far, trees: <=400 tris, 256 color / 512 arm, no normals)
    lod2_path = None
    if a.lod2_tris > 0:
        reduce_all(a.lod2_tris)
        for o in bpy.context.scene.objects:
            if o.type != "MESH":
                continue
            for slot in o.material_slots:
                mat = slot.material
                if not mat or not mat.use_nodes:
                    continue
                bsdf = mat.node_tree.nodes.get("Principled BSDF")
                if bsdf and bsdf.inputs["Normal"].links:
                    lk = bsdf.inputs["Normal"].links[0]
                    t = lk.from_node
                    if t and t.type == "NORMAL_MAP":
                        mat.node_tree.links.remove(lk)
        sil_lod2 = sil_total()
        lod2_tex = os.path.join(d, "textures_lod2")
        if os.path.isdir(lod2_tex):
            ensure_disk_backed(mesh_objs(), lod2_tex)
        lod2_path = os.path.join(OUT_ROOT, out_dir, f"{a.slug}_lod2.glb")
        export_glb(lod2_path)
        patch_glb_double_sided(lod2_path)
        g2 = glb_report(lod2_path)
        log({"slug": a.slug, "lod": 2, "path": os.path.relpath(lod2_path, ROOT),
             "bytes": os.path.getsize(lod2_path), "tris": tris_all(),
             "dims_xyz_m": [round(v, 3) for v in final_dims],
             "height_m": round(final_dims.z, 3),
             "silhouette_xz_xy": sil_lod2, "glb": g2})

    render_target = lod2_path if (lod2_path and a.category == "trees") else lod0_path
    render_name = os.path.basename(render_target).replace(".glb", ".png")
    render = render_check(render_target, os.path.join(
        os.path.dirname(RAW_ROOT), "renders", render_name))
    log({"slug": a.slug, "stage": "render_check", "render_check": render})

    diag["silhouette_before"] = sil_before
    diag["silhouette_lod0"] = sil_lod0
    log(diag)


if __name__ == "__main__":
    argv = _split_args()
    if argv and argv[0] == "--prep-textures":
        prep_textures(argv[1:])
    else:
        try:
            import bpy  # noqa
        except ImportError:
            print("Run inside Blender (blender -b -P this.py -- ...) or with --prep-textures", file=sys.stderr)
            sys.exit(2)
        run_blender(argv)
