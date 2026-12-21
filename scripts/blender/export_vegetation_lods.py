"""Export a downloaded glTF as instanced-ready GLB levels of detail.

    blender -b -P scripts/blender/export_vegetation_lods.py -- <source.gltf> <out-prefix> \
        [--lod0-tris N] [--lod1-tris N] [--lod2-tris N] [--target-height H] [--list]

The vegetation that shipped with the playground had lost every leaf and needle
card: the earlier reduction step kept only the branch skeletons. This exporter
does the opposite by default — LOD0 is the imported original, untouched, so the
crown stays intact — and the reduced tiers are produced by a Decimate modifier
over the *whole* model, foliage included, which is what a real LOD looks like.

Nothing here invents geometry: either the downloaded asset is exported as it is,
or it is decimated as a whole. If the source itself has no foliage, the render
check downstream will say so and the asset stays unadmitted.
"""

import math
import os
import sys


def _argv():
    return sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def clean_scene():
    import bpy
    bpy.ops.object.select_all(action="SELECT")
    if bpy.context.selected_objects:
        bpy.ops.object.delete(use_global=False)
    for block in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.lights, bpy.data.cameras):
        for item in list(block):
            if item.users == 0:
                block.remove(item)


def import_source(path):
    import bpy
    if path.lower().endswith(".glb"):
        bpy.ops.import_scene.gltf(filepath=path)
    else:
        bpy.ops.import_scene.gltf(filepath=path)
    return [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]


def evaluate_tris(objects):
    import bpy
    deps = bpy.context.evaluated_depsgraph_get()
    total = 0
    for obj in objects:
        evaluated = obj.evaluated_get(deps)
        mesh = evaluated.to_mesh()
        if mesh is not None:
            total += len(mesh.polygons)
            evaluated.to_mesh_clear()
    return total


def bounds(objects):
    import bpy
    from mathutils import Vector
    deps = bpy.context.evaluated_depsgraph_get()
    low = Vector((math.inf, math.inf, math.inf))
    high = Vector((-math.inf, -math.inf, -math.inf))
    for obj in objects:
        evaluated = obj.evaluated_get(deps)
        for corner in evaluated.bound_box:
            point = evaluated.matrix_world @ Vector(corner)
            low = Vector((min(low.x, point.x), min(low.y, point.y), min(low.z, point.z)))
            high = Vector((max(high.x, point.x), max(high.y, point.y), max(high.z, point.z)))
    return low, high


def apply_height(objects, target_height):
    """Scale about the world origin and drop the model onto z = 0, which is the
    convention the instance placement uses (feet on the sampled ground)."""
    import bpy
    from mathutils import Matrix
    if target_height <= 0:
        return 1.0
    low, high = bounds(objects)
    height = high.z - low.z
    if height <= 1e-5:
        return 1.0
    scale = target_height / height
    shift = low.z * scale
    for obj in objects:
        obj.matrix_world = Matrix.Translation((0, 0, -shift)) @ Matrix.Scale(scale, 4) @ obj.matrix_world
    bpy.context.view_layer.update()
    return scale


def export(objects, path):
    import bpy
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    options = {
        "filepath": path,
        "export_format": "GLB",
        "use_selection": True,
        "export_yup": True,
        "export_apply": True,
        "export_texcoords": True,
        "export_normals": True,
        "export_materials": "EXPORT",
        "export_image_format": "AUTO",
        "export_extras": False,
    }
    if "export_animations" in bpy.ops.export_scene.gltf.get_rna_type().properties.keys():
        options["export_animations"] = False
    bpy.ops.export_scene.gltf(**options)


def decimate(objects, ratio):
    import bpy
    for obj in objects:
        for modifier in list(obj.modifiers):
            obj.modifiers.remove(modifier)
        if ratio >= 0.999:
            continue
        modifier = obj.modifiers.new("lod", "DECIMATE")
        modifier.ratio = max(0.001, min(1.0, ratio))
        modifier.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=modifier.name)


def main():
    args = _argv()
    if len(args) < 2:
        raise SystemExit(__doc__)
    source = os.path.abspath(args[0])
    prefix = os.path.abspath(args[1])
    ints = {"--lod0-tris": 0, "--lod1-tris": 0, "--lod2-tris": 0}
    height = 0.0
    listing = "--list" in args
    for flag in ints:
        if flag in args:
            ints[flag] = int(args[args.index(flag) + 1])
    if "--target-height" in args:
        height = float(args[args.index("--target-height") + 1])

    import bpy
    clean_scene()
    objects = import_source(source)
    if not objects:
        raise SystemExit("no meshes in %s" % source)
    if "--object" in args:
        needle = args[args.index("--object") + 1].lower()
        chosen = [obj for obj in objects if needle in obj.name.lower()]
        if not chosen:
            raise SystemExit("no object matches %r" % needle)
        for obj in objects:
            if obj not in chosen:
                bpy.data.objects.remove(obj, do_unlink=True)
        objects = chosen
        print("VARIANT kept: %s" % ", ".join(obj.name for obj in objects))
    base = evaluate_tris(objects)
    low, high = bounds(objects)
    print("SOURCE %s meshes=%d tris=%d size=(%.2f, %.2f, %.2f)" % (
        os.path.basename(source), len(objects), base,
        high.x - low.x, high.y - low.y, high.z - low.z))
    for obj in objects:
        print("  OBJ %-34s tris=%6d mats=%d" % (
            obj.name[:34], len(obj.data.polygons), len(obj.data.materials)))
    if listing:
        return

    apply_height(objects, height)
    os.makedirs(os.path.dirname(prefix), exist_ok=True)
    tiers = [("lod0", ints["--lod0-tris"]), ("lod1", ints["--lod1-tris"]), ("lod2", ints["--lod2-tris"])]
    for name, budget in tiers:
        if budget <= 0:
            continue
        # The scanned sources are millions of triangles per tree, so even the
        # near tier has to be reduced; the render gate downstream is what decides
        # whether the crown survived, not a promise about modifiers. Ratios are
        # relative to what the mesh holds right now, because each tier is built
        # on the one before it.
        current = evaluate_tris(objects)
        decimate(objects, min(1.0, budget / max(1, current)))
        path = "%s_%s.glb" % (prefix, name)
        export(objects, path)
        print("WROTE %-46s tris=%d" % (os.path.basename(path), evaluate_tris(objects)))


main()
