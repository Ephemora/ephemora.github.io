"""EPHEMORA playground silhouette probe — deterministic headless Blender render.

Run:  blender -b -P scripts/blender/silhouette_probe.py -- --object cube \
          --out out.png [--report report.json] [--fov 55] [--res 1280x720] \
          [--glb path.glb] [--tex path.png] [--tex-channel color|normal|alpha]

Camera truth (measured live from the running playground via __PG_DEBUG__,
2026-11-29, port 4712, drive mode at rest, landscape):
    position (0, 6.2154, 9.6005)  forward (0, -0.426075, 0.904688)
    Canvas <Canvas camera={{ fov: 49, near: 0.08, far: 340 }}> is only the
    initial value; PlaygroundScene.tsx:726 overwrites fov with pose.fov every
    frame, and stepCameraFollow at rest yields CAMERA_FOV_BASE = 55
    (playgroundCameraFollow.ts:26). Chase distance 10.5 m at speed 0
    (playgroundCameraFollow.ts:199). Measured horizontal camera->aim distance
    10.0495 m; 3D distance to the object base 11.82 m.
    Canvas buffer measured 1280x720 at devicePixelRatio 1.

The object is placed at the origin, i.e. exactly under the aim point
(0, 1.48, 0), which is the framing a driver gets for an object in front of
the car. Camera sits at (0, 6.2154, -10.0495) with the measured forward.

Determinism: Workbench engine, flat emission material, AA off, filter NONE,
film transparent. Same call must print the identical SILHOUETTE_AREA_PX.
"""
import argparse
import hashlib
import json
import math
import os
import sys

import bpy
import mathutils
from mathutils import Vector

# ── measured camera truth (see docstring) ─────────────────────────────────
CAM_POS = Vector((0.0, 6.2154, -10.0495))
CAM_FORWARD = Vector((0.0, -0.42607491077603826, 0.9046878856308351)).normalized()
CAM_FOV_V_RUNTIME = 55.0   # pose.fov at rest, applied every frame
CAM_FOV_V_CANVAS = 49.0    # initial Canvas prop, overwritten after frame 1
CAM_NEAR = 0.08
CAM_FAR = 340.0
RES_X, RES_Y = 1280, 720   # measured canvas buffer size, DPR 1


def parse_args():
    argv = sys.argv
    argv = argv[argv.index("--") + 1:] if "--" in argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--object", default="cube")
    p.add_argument("--out", default="/tmp/silhouette.png")
    p.add_argument("--report", default="")
    p.add_argument("--fov", type=float, default=CAM_FOV_V_RUNTIME)
    p.add_argument("--res", default=f"{RES_X}x{RES_Y}")
    p.add_argument("--glb", default="")
    p.add_argument("--tex", default="")
    p.add_argument("--tex-channel", default="color")
    p.add_argument("--flat-color", default="")
    return p.parse_args(argv)


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    for _ in range(5):
        bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True,
                                       do_recursive=True)


def make_material(name, rgb, roughness=0.6):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    if rgb is None:
        # silhouette mode: pure emission, no lighting influence at all
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs["Color"].default_value = (1, 1, 1, 1)
        em.inputs["Strength"].default_value = 1.0
        nt.links.new(em.outputs[0], out.inputs[0])
    else:
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs["Color"].default_value = (*rgb, 1)
        nt.links.new(em.outputs[0], out.inputs[0])
    return mat


def apply_texture(obj, tex_path, channel):
    """Attach an image texture to the object. channel:
    color -> base color, normal -> normal map, alpha -> opacity mask."""
    img = bpy.data.images.load(tex_path, check_data=True)
    mat = bpy.data.materials.new(f"tex_{os.path.basename(tex_path)}_{channel}")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    if channel == "normal":
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(tex.outputs["Color"], nmap.inputs["Color"])
        bsdf = nt.nodes.new("ShaderNodeBsdfDiffuse")
        bsdf.inputs["Color"].default_value = (0.75, 0.75, 0.75, 1)
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
        nt.links.new(bsdf.outputs[0], out.inputs[0])
        # normal maps need light to show; add a fixed key light (deterministic)
        light_data = bpy.data.lights.new("key", "SUN")
        light_data.energy = 3.0
        light_data.angle = math.radians(5)
        light = bpy.data.objects.new("key", light_data)
        light.rotation_euler = mathutils.Euler((math.radians(35), 0, math.radians(20)))
        bpy.context.scene.collection.objects.link(light)
    elif channel == "alpha":
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs["Color"].default_value = (0.18, 0.45, 0.32, 1)
        nt.links.new(tex.outputs["Color"], em.inputs["Alpha"])
        nt.links.new(em.outputs[0], out.inputs[0])
        if hasattr(mat, "blend_method"):
            mat.blend_method = "CLIP"
        mat.use_backface_culling = False
    else:
        em = nt.nodes.new("ShaderNodeEmission")
        nt.links.new(tex.outputs["Color"], em.inputs["Color"])
        nt.links.new(em.outputs[0], out.inputs[0])
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    return mat


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def add_cube():
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0.5, 0))
    return bpy.context.active_object


def add_ball():
    # matches models.ts:596 new THREE.SphereGeometry(0.52, 16, 12)
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=16, ring_count=12, radius=0.52, location=(0, 0.5, 0))
    return bpy.context.active_object


def add_tire():
    """One wheel as in models.ts:1086-1101: cylinder r=0.43 w=0.31 +
    20 tread blocks 0.13x0.28x0.07 at r=0.425. Axis along X (car width)."""
    import bmesh
    bm = bmesh.new()
    ret = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=28,
                                radius1=0.43, radius2=0.43, depth=0.31)
    # rotate so cylinder axis is X
    bmesh.ops.rotate(bm, verts=bm.verts,
                     cent=(0, 0, 0),
                     matrix=mathutils.Matrix.Rotation(math.radians(90), 3, "Y"))
    for i in range(20):
        angle = (i / 20) * math.pi * 2
        mat_rot = mathutils.Matrix.Rotation(-angle, 4, "Z")
        mat_loc = mathutils.Matrix.Translation(
            Vector((math.cos(angle) * 0.425, 0, math.sin(angle) * 0.425)))
        # tread box: 0.13 (tangential) x 0.28 (axial) x 0.07 (radial)
        res = bmesh.ops.create_cube(bm, size=1.0,
                                    matrix=mat_loc @ mat_rot @
                                    mathutils.Matrix.Diagonal(
                                        Vector((0.07, 0.28, 0.13))).to_4x4())
        # note: radial = local X after rotation
    mesh = bpy.data.meshes.new("tire")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("tire", mesh)
    obj.location = (0, 0.43, 0)
    return link(obj)


def add_bin():
    """Muelleimer: tapered drum + rim ring + domed lid with pull knob."""
    import bmesh
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=16,
                          radius1=0.24, radius2=0.30, depth=0.78)
    for v in bm.verts:
        v.co.z += 0.39
    mesh = bpy.data.meshes.new("bin_body")
    bm.to_mesh(mesh)
    bm.free()
    body = link(bpy.data.objects.new("bin_body", mesh))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.30, minor_radius=0.03,
                                     major_segments=16, minor_segments=6,
                                     location=(0, 0.80, 0))
    rim = bpy.context.active_object
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.31, depth=0.05,
                                        location=(0, 0.855, 0))
    lid = bpy.context.active_object
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=0.07,
                                         location=(0, 0.90, 0))
    knob = bpy.context.active_object
    knob.scale = (1, 1, 0.6)
    for o in (rim, lid, knob):
        o.select_set(True)
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    return body


def add_crate():
    """Holzkiste: 0.62 cube with recessed plank gaps on the faces."""
    import bmesh
    bm = bmesh.new()
    s = 0.62
    bmesh.ops.create_cube(bm, size=1.0,
                          matrix=mathutils.Matrix.Diagonal(Vector((s, s, s))).to_4x4())
    for v in bm.verts:
        v.co.z += s / 2
    # plank grooves: push in verts whose z is near the third lines on side faces
    for v in bm.verts:
        if abs(v.co.x) > s / 2 - 1e-6 or abs(v.co.y) > s / 2 - 1e-6:
            for line in (s / 3, 2 * s / 3):
                if abs(v.co.z - line) < 1e-6:
                    v.co.x *= 0.93 if abs(v.co.x) > s / 2 - 1e-6 else 1
                    v.co.y *= 0.93 if abs(v.co.y) > s / 2 - 1e-6 else 1
    mesh = bpy.data.meshes.new("crate")
    bm.to_mesh(mesh)
    bm.free()
    return link(bpy.data.objects.new("crate", mesh))


def add_cone():
    """Huetchen as in models.ts:577-581: base 0.44x0.44x0.07 + cone r=0.24 h=0.52."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.035, 0))
    base = bpy.context.active_object
    base.scale = (0.44, 0.44, 0.07)
    bpy.ops.mesh.primitive_cone_add(vertices=10, radius1=0.24, radius2=0.0,
                                    depth=0.52, location=(0, 0.34, 0))
    cone = bpy.context.active_object
    cone.select_set(True)
    base.select_set(True)
    bpy.context.view_layer.objects.active = base
    bpy.ops.object.join()
    return base


def add_leafcard():
    """Blattkarte: flat leaf-shaped card, 0.42 m long, 0.26 m wide, 0.01 thick."""
    import bmesh
    bm = bmesh.new()
    outline = [(-0.21, 0.0), (-0.12, 0.10), (0.02, 0.13), (0.14, 0.09),
               (0.21, 0.0), (0.14, -0.09), (0.02, -0.13), (-0.12, -0.10)]
    verts_top = [bm.verts.new((x, y, 0.005)) for x, y in outline]
    verts_bot = [bm.verts.new((x, y, -0.005)) for x, y in outline]
    bm.faces.new(verts_top)
    bm.faces.new(list(reversed(verts_bot)))
    for i in range(len(outline)):
        j = (i + 1) % len(outline)
        bm.faces.new([verts_top[i], verts_top[j], verts_bot[j], verts_bot[i]])
    mesh = bpy.data.meshes.new("leafcard")
    bm.to_mesh(mesh)
    bm.free()
    obj = link(bpy.data.objects.new("leafcard", mesh))
    obj.rotation_euler = (math.radians(90), 0, 0)  # stand it upright
    obj.location = (0, 0.14, 0)
    return obj


def add_glb(path):
    bpy.ops.import_scene.gltf(filepath=path)
    objs = [o for o in bpy.context.selected_objects if o.type == "MESH"]
    # drop imported materials so the silhouette material governs
    for o in objs:
        o.data.materials.clear()
    if len(objs) == 1:
        return objs[0]
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    return objs[0]


BUILDERS = {
    "cube": add_cube,
    "ball": add_ball,
    "tire": add_tire,
    "bin": add_bin,
    "crate": add_crate,
    "cone": add_cone,
    "leafcard": add_leafcard,
}


def main():
    args = parse_args()
    res_x, res_y = (int(v) for v in args.res.lower().split("x"))
    clear_scene()

    obj = add_glb(args.glb) if args.glb else BUILDERS[args.object]()

    # ensure object base sits on z=0
    if not args.glb:
        pass  # builders already ground the objects
    else:
        min_z = min((obj.matrix_world @ Vector(c)).z for c in obj.bound_box)
        obj.location.z -= min_z

    silhouette_mode = not args.tex and not args.flat_color
    if args.glb and not args.tex and not args.flat_color:
        obj.data.materials.append(make_material("sil", None))
    elif args.tex:
        apply_texture(obj, args.tex, args.tex_channel)
    elif args.flat_color:
        rgb = tuple(int(args.flat_color[i:i + 2], 16) / 255 for i in (0, 2, 4))
        obj.data.materials.clear()
        obj.data.materials.append(make_material("flat", rgb))
    elif silhouette_mode:
        obj.data.materials.append(make_material("sil", None))

    # camera: measured rest pose, object under the aim point
    cam_data = bpy.data.cameras.new("probe_cam")
    cam_data.clip_start = CAM_NEAR
    cam_data.clip_end = CAM_FAR
    cam_data.sensor_fit = "VERTICAL"
    cam_data.sensor_width = 36.0
    cam_data.lens = 18.0 / math.tan(math.radians(args.fov) / 2)
    cam = bpy.data.objects.new("probe_cam", cam_data)
    cam.location = CAM_POS
    cam.rotation_euler = CAM_FORWARD.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(cam)
    bpy.context.scene.camera = cam

    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    if hasattr(scene, "eevee"):
        scene.eevee.taa_render_samples = 1
        for attr in ("use_raytracing", "use_shadows"):
            if hasattr(scene.eevee, attr):
                setattr(scene.eevee, attr, False)
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.film_transparent = True
    if hasattr(scene.render, "filter_type"):
        scene.render.filter_type = "NONE"
    scene.render.filter_size = 0.0
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    scene.render.filepath = args.out
    bpy.ops.render.render(write_still=True)

    # measure silhouette from the rendered buffer
    img = bpy.data.images.load(args.out, check_data=True)
    px = list(img.pixels)  # RGBA floats, bottom-up
    count = 0
    min_x, min_y, max_x, max_y = res_x, res_y, -1, -1
    lum_sum = 0.0
    lum_sum2 = 0.0
    for i in range(0, len(px), 4):
        a = px[i + 3]
        if a > 0.5:
            count += 1
            p = i // 4
            x = p % res_x
            y = p // res_x
            if x < min_x: min_x = x
            if x > max_x: max_x = x
            if y < min_y: min_y = y
            if y > max_y: max_y = y
            lum = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]
            lum_sum += lum
            lum_sum2 += lum * lum
    mean = lum_sum / count if count else 0.0
    var = max(0.0, lum_sum2 / count - mean * mean) if count else 0.0
    contrast_rms = math.sqrt(var)
    bpy.data.images.remove(img)

    with open(args.out, "rb") as fh:
        png_hash = hashlib.sha256(fh.read()).hexdigest()[:16]

    report = {
        "object": args.object,
        "glb": args.glb or None,
        "tex": args.tex or None,
        "tex_channel": args.tex_channel if args.tex else None,
        "fov_v": args.fov,
        "res": [res_x, res_y],
        "camera_position": list(CAM_POS),
        "camera_forward": list(CAM_FORWARD),
        "camera_distance_3d": round((CAM_POS - Vector((0, 0.3, 0))).length, 4),
        "silhouette_area_px": count,
        "silhouette_bbox": [max_x - min_x + 1, max_y - min_y + 1] if count else [0, 0],
        "contrast_rms": round(contrast_rms, 5),
        "png": args.out,
        "png_sha256_16": png_hash,
    }
    print("SILHOUETTE_AREA_PX=" + str(count))
    print("SILHOUETTE_BBOX=" + f"{report['silhouette_bbox'][0]}x{report['silhouette_bbox'][1]}")
    print("CONTRAST_RMS=" + report["contrast_rms"].__str__())
    print("PNG=" + args.out)
    print("PNG_SHA256_16=" + png_hash)
    if args.report:
        os.makedirs(os.path.dirname(os.path.abspath(args.report)), exist_ok=True)
        with open(args.report, "w") as fh:
            json.dump(report, fh, indent=1)


main()
