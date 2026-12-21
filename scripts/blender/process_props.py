#!/usr/bin/env python3
"""Blender-headless processor for Poly Haven props -> three.js GLBs + mini-LODs.

Run:  /opt/homebrew/bin/blender -b -P scripts/blender/process_props.py -- \
          <selection.json> <raw_dir> <out_dir> <results.json>

Per prop (all from the Poly Haven CC0 cache under <raw_dir>/<slug>/):
  * import .gltf, drop cameras/lights, join meshes (materials preserved as slots)
  * normalize to 1 IE = 1 m, footprint centred on X/Y, min Z (ground) = 0
  * keep native authored scale (Poly Haven models are metric); optional per-prop
    scale override; sanity-clamp absurd units
  * triangle budget via DECIMATE: <= tri_budget (6000 default / 2000 small / 8000 light)
  * pack textures, downscale to tex_limit px, recompress JPEG Q80 (LOD0); LOD1 tex <= 512
  * export GLB -> <out_dir>/<category>/<name>.glb  and  <name>_lod1.glb (<=35% tris)
  * append measured metrics to <results.json>
"""
import json
import os
import sys
import time

import bpy
import mathutils


def log(*a):
    print("[process]", *a, flush=True)


def purge_scene():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for block in (bpy.data.meshes, bpy.data.materials, bpy.data.textures,
                  bpy.data.images, bpy.data.lights, bpy.data.cameras):
        for item in list(block):
            if item.users == 0:
                block.remove(item)
    try:
        bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=4)
    except Exception:  # noqa: BLE001
        pass


def world_bbox(obj):
    from mathutils import Vector
    coords = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    mn = Vector((min(c.x for c in coords), min(c.y for c in coords), min(c.z for c in coords)))
    mx = Vector((max(c.x for c in coords), max(c.y for c in coords), max(c.z for c in coords)))
    return mn, mx


def tri_count(obj):
    m = obj.data
    return sum(len(p.vertices) - 2 for p in m.polygons)


def set_unit_scale(obj, scale):
    if abs(scale - 1.0) < 1e-6:
        return
    obj.scale = (scale, scale, scale)
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)


def process_images(limit, quality, tmp_dir):
    """Downscale oversized images and FORCE a real JPEG re-encode at the given
    quality, then pack, so the GLB embeds compressed bytes (the exporter's AUTO
    mode otherwise embeds the source JPEG verbatim). Returns the max pixel size."""
    scene = bpy.context.scene
    q = int(round(quality * 100)) if quality <= 1 else int(quality)
    scene.render.image_settings.file_format = 'JPEG'
    scene.render.image_settings.quality = max(1, min(100, q))
    os.makedirs(tmp_dir, exist_ok=True)
    seen = set()
    max_seen = 0
    for i, img in enumerate(bpy.data.images):
        if img.name in seen or img.size[0] == 0 or img.size[1] == 0:
            continue
        seen.add(img.name)
        w, h = img.size[0], img.size[1]
        if max(w, h) > limit:
            if w >= h:
                img.scale(limit, max(1, int(round(h * limit / w))))
            else:
                img.scale(max(1, int(round(w * limit / h))), limit)
        # Unpack to a scratch file, then save back as JPEG at target quality so the
        # packed buffer holds the re-encoded bytes.
        try:
            if img.packed_file:
                img.unpack(method='WRITE_ORIGINAL')
        except Exception:  # noqa: BLE001
            pass
        try:
            img.file_format = 'JPEG'
            tmp_path = os.path.join(tmp_dir, f"tex_{i}.jpg")
            img.filepath_raw = tmp_path
            img.save()
        except Exception as ex:  # noqa: BLE001 - fall back to buffer embed
            log(f"    img.save() fallback for {img.name}: {ex}")
        try:
            img.pack()
        except Exception:  # noqa: BLE001
            pass
        max_seen = max(max_seen, img.size[0], img.size[1])
    return max_seen


def process_prop(prop, raw_dir, out_dir):
    slug, name, cat = prop["slug"], prop["name"], prop["category"]
    tri_budget = prop.get("tri_budget", 6000)
    tex_limit = prop.get("tex_limit", 1024)
    # optional global cap so the full set fits the 20 MB budget without re-editing JSON
    cap = int(os.environ.get("PROPS_TEX_CAP", "0"))
    if cap > 0:
        tex_limit = min(tex_limit, cap)
    lod1_cap = int(os.environ.get("PROPS_LOD1_CAP", "512"))
    scale = prop.get("scale", 1.0)
    purge_scene()

    # locate the imported .gltf (not .bin/textures)
    base = os.path.join(raw_dir, slug)
    gltf_files = [f for f in os.listdir(base) if f.lower().endswith(".gltf")]
    if not gltf_files:
        raise RuntimeError(f"no .gltf in {base}")
    src = os.path.join(base, sorted(gltf_files)[0])

    bpy.ops.import_scene.gltf(filepath=src)

    # Drop cameras/lights; strip skinning so decimate works on static meshes.
    for o in list(bpy.context.scene.objects):
        if o.type in ('CAMERA', 'LIGHT', 'ARMATURE'):
            bpy.data.objects.remove(o, do_unlink=True)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    if not meshes:
        raise RuntimeError("no mesh after import")
    for o in meshes:
        for mod in [m for m in o.modifiers if m.type == 'ARMATURE']:
            o.modifiers.remove(mod)
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active

    # Decimate/modifiers require single-user mesh data. Always detach a fresh mesh
    # so a shared/orphan-referenced datablock can never raise "multi-user data".
    obj.data = obj.data.copy()

    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    if abs(scale - 1.0) > 1e-6:
        set_unit_scale(obj, scale)

    # ground + centre: min Z -> 0, footprint centre -> origin
    mn, mx = world_bbox(obj)
    cx, cy = (mn.x + mx.x) / 2.0, (mn.y + mx.y) / 2.0
    for v in obj.data.vertices:
        v.co.x -= cx
        v.co.y -= cy
        v.co.z -= mn.z
    bpy.context.view_layer.update()

    dims = world_bbox(obj)
    real = (round(dims[1].x - dims[0].x, 3), round(dims[1].y - dims[0].y, 3), round(dims[1].z - dims[0].z, 3))
    if real[2] < 0.001 or real[2] > 60:
        raise RuntimeError(f"implausible height {real} m (unit/scale issue)")

    # tri budget
    t0 = tri_count(obj)
    if t0 > tri_budget:
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        mod = obj.modifiers.new("dec", 'DECIMATE')
        mod.ratio = max(0.001, tri_budget / t0)
        bpy.ops.object.modifier_apply(modifier=mod.name)
    tris_lod0 = tri_count(obj)

    # textures LOD0
    tex_lod0 = process_images(tex_limit, prop.get("quality", 0.80),
                              os.path.join(out_dir, "_texcache", name, "lod0"))

    cat_dir = os.path.join(out_dir, cat)
    os.makedirs(cat_dir, exist_ok=True)
    out0 = os.path.join(cat_dir, f"{name}.glb")
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(filepath=out0, export_format='GLB', use_selection=True,
                              export_apply=True, export_yup=False,
                              export_image_format='AUTO', export_extras=False)

    # LOD1: decimate to <=35% of LOD0, textures <=512
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    mod = obj.modifiers.new("dec1", 'DECIMATE')
    mod.ratio = 0.34
    bpy.ops.object.modifier_apply(modifier=mod.name)
    tris_lod1 = tri_count(obj)
    tex_lod1 = process_images(min(tex_limit, lod1_cap), prop.get("quality", 0.80),
                              os.path.join(out_dir, "_texcache", name, "lod1"))
    out1 = os.path.join(cat_dir, f"{name}_lod1.glb")
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(filepath=out1, export_format='GLB', use_selection=True,
                              export_apply=True, export_yup=False,
                              export_image_format='AUTO', export_extras=False)

    b0 = os.path.getsize(out0)
    b1 = os.path.getsize(out1)
    mats = sorted({ms.material.name for ms in obj.material_slots if ms.material})
    log(f"{name:16} {cat:9} tris {tris_lod0}->{tris_lod1} dims {real} "
        f"bytes {b0}+{b1} tex {tex_lod0} mats {mats}")
    return {"slug": slug, "name": name, "category": cat,
            "tris_lod0": tris_lod0, "tris_lod1": tris_lod1,
            "dims": real, "bytes_lod0": b0, "bytes_lod1": b1,
            "tex_max_lod0": tex_lod0, "materials": mats,
            "src_gltf": src}


def main():
    argv = sys.argv[sys.argv.index("--") + 1:]
    sel_path, raw_dir, out_dir, results_path = argv[0], argv[1], argv[2], argv[3]
    sel = json.load(open(sel_path))
    os.makedirs(out_dir, exist_ok=True)
    results = []
    for prop in sel["props"]:
        t = time.time()
        try:
            r = process_prop(prop, raw_dir, out_dir)
            r["ok"] = True
            r["secs"] = round(time.time() - t, 1)
            results.append(r)
        except Exception as e:  # noqa: BLE001
            log(f"{prop['name']} FAIL {e}")
            results.append({"slug": prop["slug"], "name": prop["name"],
                            "category": prop["category"], "ok": False, "error": str(e)})
    with open(results_path, "w") as fh:
        json.dump(results, fh, indent=1)
    total = sum(r.get("bytes_lod0", 0) + r.get("bytes_lod1", 0) for r in results if r.get("ok"))
    log(f"DONE ok={sum(1 for r in results if r.get('ok'))} "
        f"fail={sum(1 for r in results if not r.get('ok'))} total_bytes={total}")


if __name__ == "__main__":
    main()
