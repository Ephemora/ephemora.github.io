import argparse
import json
import math
import os
import sys

import bpy
from mathutils import Vector


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="public/models/ephemora-offroader.glb")
    parser.add_argument("--blend", default=".qa-browser/artifacts/offroader/ephemora-offroader.blend")
    parser.add_argument("--render", default=".qa-browser/artifacts/offroader/hero.png")
    parser.add_argument("--report", default=".qa-browser/artifacts/offroader/model-report.json")
    return parser.parse_args(argv)


def material(name, color, metallic=0.0, roughness=0.5, emission=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Roughness"].default_value = roughness
    if metallic >= 0.5:
        shader.inputs["Coat Weight"].default_value = 0.38
        shader.inputs["Coat Roughness"].default_value = 0.18
    if emission:
        shader.inputs["Emission Color"].default_value = (*color, 1)
        shader.inputs["Emission Strength"].default_value = emission
    return mat


def finish(obj, name, mat, parent=None):
    obj.name = name
    if mat:
        obj.data.materials.append(mat)
    if parent:
        obj.parent = parent
    return obj


def box(name, location, dimensions, mat, bevel=0.025, parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    obj = bpy.context.object
    obj.scale = dimensions
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        mod = obj.modifiers.new("Edge precision", "BEVEL")
        mod.width = bevel
        mod.segments = 3
        mod.limit_method = "ANGLE"
        normals = obj.modifiers.new("Weighted surface normals", "WEIGHTED_NORMAL")
        normals.keep_sharp = True
        for polygon in obj.data.polygons:
            polygon.use_smooth = True
    return finish(obj, name, mat, parent)


def cylinder(name, location, radius, depth, mat, axis="X", vertices=32, parent=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=location)
    obj = bpy.context.object
    if axis == "X":
        obj.rotation_euler[1] = math.pi / 2
    elif axis == "Y":
        obj.rotation_euler[0] = math.pi / 2
    bevel = obj.modifiers.new("Rim softness", "BEVEL")
    bevel.width = min(0.018, radius * 0.08)
    bevel.segments = 2
    return finish(obj, name, mat, parent)


def torus(name, location, major, minor, mat, axis="X", parent=None):
    bpy.ops.mesh.primitive_torus_add(major_segments=32, minor_segments=8, location=location, major_radius=major, minor_radius=minor)
    obj = bpy.context.object
    if axis == "X":
        obj.rotation_euler[1] = math.pi / 2
    elif axis == "Y":
        obj.rotation_euler[0] = math.pi / 2
    return finish(obj, name, mat, parent)


def mesh_quad(name, vertices, mat, parent=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], [(0, 1, 2, 3)])
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return finish(obj, name, mat, parent)


def make_tread(name, radius, width, mat):
    vertices = []
    faces = []
    for index in range(30):
        angle = index * math.tau / 30
        center = Vector((0, math.cos(angle) * radius, math.sin(angle) * radius))
        tangent = Vector((0, -math.sin(angle), math.cos(angle)))
        radial = Vector((0, math.cos(angle), math.sin(angle)))
        axial = Vector((1, 0, 0))
        base = len(vertices)
        for side in (-1, 1):
            for along in (-1, 1):
                for high in (0, 1):
                    point = center + tangent * along * 0.065 + axial * side * width * 0.46 + radial * (0.018 + high * 0.042)
                    vertices.append(tuple(point))
        faces.extend([
            (base, base + 1, base + 3, base + 2),
            (base + 4, base + 6, base + 7, base + 5),
            (base, base + 4, base + 5, base + 1),
            (base + 2, base + 3, base + 7, base + 6),
            (base, base + 2, base + 6, base + 4),
            (base + 1, base + 5, base + 7, base + 3),
        ])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def make_wheel(name, location, mats, parent, spare=False):
    pivot = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(pivot)
    pivot.location = location
    pivot.parent = parent
    axis = "Y" if spare else "X"
    tire = cylinder(name + "_Tire", (0, 0, 0), 0.49, 0.36, mats["rubber"], axis=axis, vertices=40, parent=pivot)
    if not spare:
        tread = make_tread(name + "_Tread", 0.492, 0.36, mats["rubber"])
        tread.parent = pivot
    for side in (-1, 1):
        offset = Vector((side * 0.185, 0, 0)) if not spare else Vector((0, side * 0.185, 0))
        torus(name + "_Sidewall", offset, 0.37, 0.095, mats["rubber"], axis=axis, parent=pivot)
        cylinder(name + "_Rim", offset * 1.09, 0.285, 0.025, mats["metal"], axis=axis, parent=pivot)
        cylinder(name + "_Hub", offset * 1.16, 0.095, 0.05, mats["dark"], axis=axis, parent=pivot)
        for index in range(6):
            angle = index * math.tau / 6
            if not spare:
                spoke_location = Vector((offset.x * 1.18, math.cos(angle) * 0.17, math.sin(angle) * 0.17))
                spoke = box(name + f"_Spoke_{index}", spoke_location, (0.032, 0.23, 0.055), mats["metal"], 0.012, pivot)
                spoke.rotation_euler[0] = -angle
            else:
                spoke_location = Vector((math.cos(angle) * 0.17, offset.y * 1.18, math.sin(angle) * 0.17))
                spoke = box(name + f"_Spoke_{index}", spoke_location, (0.23, 0.032, 0.055), mats["metal"], 0.012, pivot)
                spoke.rotation_euler[1] = angle
    return pivot


def decal(name, location, rotation_y, image_path, parent):
    image = bpy.data.images.load(image_path, check_existing=True)
    mat = bpy.data.materials.new(name + "_Ink")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    nodes.clear()
    output = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.65
    texture = nodes.new("ShaderNodeTexImage")
    texture.image = image
    mat.node_tree.links.new(texture.outputs["Color"], bsdf.inputs["Base Color"])
    mat.node_tree.links.new(texture.outputs["Alpha"], bsdf.inputs["Alpha"])
    mat.node_tree.links.new(bsdf.outputs["BSDF"], output.inputs["Surface"])
    mat.surface_render_method = "DITHERED"
    ratio = image.size[1] / image.size[0]
    bpy.ops.mesh.primitive_plane_add(size=1, location=location)
    obj = bpy.context.object
    obj.scale = (0.88, 0.88 * ratio, 1)
    obj.rotation_euler[1] = rotation_y
    if rotation_y < 0:
        for layer in obj.data.uv_layers:
            for coordinate in layer.data:
                coordinate.uv.x = 1 - coordinate.uv.x
    return finish(obj, name, mat, parent)


def merge_static_meshes(parent):
    groups = {}
    for child in list(parent.children):
        if child.type == "MESH" and child.data.materials:
            groups.setdefault(child.data.materials[0].name, []).append(child)
    for name, objects in groups.items():
        if len(objects) < 2:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        for obj in objects:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objects[0]
        bpy.ops.object.join()
        bpy.context.object.name = parent.name + "_" + name.replace(" ", "_")


def build(args):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    mats = {
        "paint": material("Forest metallic paint", (0.012, 0.047, 0.035), 0.68, 0.24),
        "dark": material("Graphite satin", (0.022, 0.026, 0.028), 0.35, 0.4),
        "rubber": material("All terrain rubber", (0.012, 0.014, 0.015), 0.0, 0.88),
        "metal": material("Satin aluminium", (0.29, 0.31, 0.30), 0.78, 0.31),
        "glass": material("Smoked glass", (0.025, 0.052, 0.059), 0.62, 0.14),
        "light": material("Warm LED", (1.0, 0.88, 0.64), 0.0, 0.22, 3.0),
        "red": material("Vermilion recovery", (0.55, 0.085, 0.045), 0.25, 0.38),
        "cloth": material("Charcoal luggage", (0.045, 0.047, 0.043), 0.0, 0.94),
    }
    root = bpy.data.objects.new("EPHEMORA_OFFROADER", None)
    bpy.context.collection.objects.link(root)

    box("Chassis", (0, 0, 0.76), (1.78, 3.92, 0.24), mats["dark"], 0.055, root)
    box("Lower body", (0, 0, 1.03), (1.94, 4.12, 0.58), mats["paint"], 0.07, root)
    box("Hood", (0, -1.35, 1.38), (1.90, 1.37, 0.18), mats["paint"], 0.055, root)
    box("Cabin belt", (0, 0.44, 1.43), (1.94, 2.74, 0.56), mats["paint"], 0.045, root)
    box("Roof", (0, 0.48, 2.20), (2.00, 2.48, 0.13), mats["paint"], 0.04, root)
    box("Rear quarter", (0, 1.68, 1.70), (1.94, 0.28, 0.86), mats["paint"], 0.045, root)
    box("Front bumper", (0, -2.14, 0.86), (2.13, 0.27, 0.30), mats["dark"], 0.06, root)
    box("Rear bumper", (0, 2.13, 0.82), (2.08, 0.24, 0.24), mats["dark"], 0.045, root)
    box("Skid plate", (0, -2.18, 0.66), (1.26, 0.12, 0.20), mats["metal"], 0.025, root)
    box("Underbody protection", (0, 0.05, 0.61), (1.45, 2.72, 0.12), mats["dark"], 0.025, root)

    mesh_quad("Windshield", [(-0.86, -0.78, 1.58), (0.86, -0.78, 1.58), (0.86, -0.40, 2.13), (-0.86, -0.40, 2.13)], mats["glass"], root)
    mesh_quad("Rear glass", [(-0.86, 1.66, 1.58), (-0.86, 1.66, 2.12), (0.86, 1.66, 2.12), (0.86, 1.66, 1.58)], mats["glass"], root)
    for side in (-1, 1):
        x = side * 0.972
        mesh_quad(f"Front side glass {side}", [(x, -0.74, 1.60), (x, -0.38, 2.12), (x, 0.35, 2.12), (x, 0.35, 1.60)], mats["glass"], root)
        mesh_quad(f"Rear side glass {side}", [(x, 0.43, 1.60), (x, 0.43, 2.12), (x, 1.56, 2.12), (x, 1.56, 1.60)], mats["glass"], root)
        box(f"B pillar {side}", (x, 0.39, 1.88), (0.045, 0.085, 0.58), mats["dark"], 0.012, root)
        box(f"Door seam front {side}", (x, -0.36, 1.24), (0.018, 0.022, 0.48), mats["dark"], 0.004, root)
        box(f"Door seam rear {side}", (x, 0.43, 1.24), (0.018, 0.022, 0.48), mats["dark"], 0.004, root)
        for y in (-0.12, 1.10):
            box(f"Door handle {side} {y}", (x * 1.015, y, 1.47), (0.045, 0.20, 0.045), mats["dark"], 0.012, root)
        box(f"Side step {side}", (side * 1.02, 0.18, 0.65), (0.23, 2.24, 0.11), mats["dark"], 0.03, root)
        box(f"Mirror arm {side}", (side * 1.02, -0.58, 1.69), (0.26, 0.06, 0.06), mats["dark"], 0.02, root)
        box(f"Mirror {side}", (side * 1.18, -0.59, 1.73), (0.13, 0.22, 0.16), mats["dark"], 0.045, root)
        for y in (-1.44, 1.43):
            box(f"Wheel arch crown {side} {y}", (side * 0.99, y, 1.11), (0.16, 1.24, 0.12), mats["dark"], 0.035, root)
            for offset in (-0.61, 0.61):
                box(f"Wheel arch leg {side} {y} {offset}", (side * 0.99, y + offset, 0.88), (0.16, 0.13, 0.52), mats["dark"], 0.03, root)
        box(f"Rear light {side}", (side * 0.78, 2.085, 1.25), (0.25, 0.055, 0.31), mats["red"], 0.025, root)
        torus(f"Recovery eye {side}", (side * 0.70, -2.30, 0.78), 0.085, 0.025, mats["red"], axis="Y", parent=root)

    box("Grille frame", (0, -2.085, 1.13), (1.10, 0.09, 0.47), mats["dark"], 0.04, root)
    for index in range(7):
        box(f"Grille slat {index}", ((index - 3) * 0.135, -2.143, 1.13), (0.062, 0.035, 0.34), mats["metal"], 0.012, root)
    for side in (-1, 1):
        cylinder(f"Headlight {side}", (side * 0.73, -2.10, 1.29), 0.155, 0.075, mats["light"], axis="Y", parent=root)
        torus(f"Headlight ring {side}", (side * 0.73, -2.15, 1.29), 0.16, 0.025, mats["dark"], axis="Y", parent=root)
        cylinder(f"Indicator {side}", (side * 0.74, -2.14, 1.06), 0.052, 0.03, mats["light"], axis="Y", parent=root)
    box("Winch", (0, -2.30, 0.90), (0.46, 0.11, 0.16), mats["dark"], 0.025, root)
    cylinder("Winch drum", (0, -2.37, 0.91), 0.075, 0.32, mats["metal"], axis="X", parent=root)
    for side in (-1, 1):
        box(f"Hood latch {side}", (side * 0.63, -1.55, 1.49), (0.12, 0.18, 0.045), mats["dark"], 0.012, root)
        box(f"Headlight guard vertical {side}", (side * 0.73, -2.18, 1.29), (0.028, 0.035, 0.36), mats["dark"], 0.008, root)
        box(f"Headlight guard horizontal {side}", (side * 0.73, -2.19, 1.29), (0.36, 0.035, 0.028), mats["dark"], 0.008, root)
        box(f"Bumper upright {side}", (side * 0.88, -2.29, 0.98), (0.09, 0.09, 0.54), mats["dark"], 0.025, root)
    box("Front bumper crossbar", (0, -2.30, 1.13), (1.84, 0.09, 0.09), mats["dark"], 0.025, root)
    for side in (-1, 1):
        box(f"Windscreen wiper {side}", (side * 0.38, -0.805, 1.76), (0.028, 0.025, 0.46), mats["dark"], 0.006, root)
    for height in (1.64, 2.02):
        box(f"Side cage horizontal {height}", (1.04, 0.62, height), (0.045, 1.70, 0.045), mats["dark"], 0.012, root)

    for side in (-1, 1):
        box(f"Roof rail {side}", (side * 0.83, 0.48, 2.33), (0.055, 2.30, 0.07), mats["dark"], 0.018, root)
    for y in (-0.56, 0.46, 1.50):
        box(f"Rack crossbar {y}", (0, y, 2.34), (1.76, 0.055, 0.06), mats["dark"], 0.018, root)
    for index in range(6):
        x = (index - 2.5) * 0.27
        cylinder(f"Roof spotlight {index}", (x, -0.56, 2.49), 0.086, 0.10, mats["dark"], axis="Y", parent=root)
        cylinder(f"Roof spotlight lens {index}", (x, -0.622, 2.49), 0.069, 0.012, mats["light"], axis="Y", parent=root)
    cylinder("Roof luggage roll", (0, 1.12, 2.48), 0.18, 0.92, mats["cloth"], axis="X", parent=root)
    for x in (-0.34, 0.34):
        torus(f"Luggage strap {x}", (x, 1.12, 2.48), 0.184, 0.018, mats["dark"], axis="X", parent=root)

    box("Snorkel base", (1.04, -0.66, 1.68), (0.10, 0.15, 1.14), mats["dark"], 0.035, root)
    box("Snorkel head", (1.04, -0.73, 2.25), (0.17, 0.27, 0.16), mats["dark"], 0.045, root)
    box("Roll cage rail left", (-1.01, 0.62, 1.92), (0.055, 1.70, 0.055), mats["dark"], 0.015, root)
    box("Roll cage rail right", (1.01, 0.62, 1.92), (0.055, 1.70, 0.055), mats["dark"], 0.015, root)
    for y in (-0.20, 1.45):
        box(f"Roll cage brace {y}", (1.01, y, 1.92), (0.055, 0.055, 0.55), mats["dark"], 0.015, root)

    wheel_positions = {
        "Wheel_FL": (-1.02, -1.44, 0.52),
        "Wheel_FR": (1.02, -1.44, 0.52),
        "Wheel_RL": (-1.02, 1.43, 0.52),
        "Wheel_RR": (1.02, 1.43, 0.52),
    }
    for name, location in wheel_positions.items():
        make_wheel(name, location, mats, root)
    make_wheel("Spare_Wheel", (0, 2.24, 1.36), mats, root, spare=True)

    project_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    decal_path = os.path.join(project_root, "public/brand/png/ephemora-wordmark-on-dark@2x.png")
    decal("Brand mark left", (-0.985, 0.68, 1.27), -math.pi / 2, decal_path, root)
    decal("Brand mark right", (0.985, 0.68, 1.27), math.pi / 2, decal_path, root)

    merge_static_meshes(root)
    for wheel in [child for child in root.children if child.name.startswith("Wheel_") or child.name == "Spare_Wheel"]:
        merge_static_meshes(wheel)

    bpy.ops.object.select_all(action="DESELECT")
    root.select_set(True)
    for child in root.children_recursive:
        child.select_set(True)
    bpy.context.view_layer.objects.active = root

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=os.path.abspath(args.out), export_format="GLB", use_selection=True, export_apply=True, export_yup=True)
    os.makedirs(os.path.dirname(os.path.abspath(args.blend)), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(args.blend))

    corners = [child.matrix_world @ Vector(corner) for child in root.children_recursive if child.type == "MESH" for corner in child.bound_box]
    minimum = [min(point[axis] for point in corners) for axis in range(3)]
    maximum = [max(point[axis] for point in corners) for axis in range(3)]
    report = {
        "model": "EPHEMORA_OFFROADER",
        "source": "scripts/blender/build_offroader.py",
        "glb": os.path.abspath(args.out),
        "bytes": os.path.getsize(os.path.abspath(args.out)),
        "dimensions_m": [round(maximum[i] - minimum[i], 3) for i in range(3)],
        "wheel_pivots": list(wheel_positions) + ["Spare_Wheel"],
        "mesh_parts": sum(1 for child in root.children_recursive if child.type == "MESH"),
    }
    os.makedirs(os.path.dirname(os.path.abspath(args.report)), exist_ok=True)
    with open(os.path.abspath(args.report), "w", encoding="utf-8") as handle:
        json.dump(report, handle, indent=2)
    print(json.dumps(report, indent=2))

    bpy.ops.object.select_all(action="SELECT")
    for obj in list(bpy.context.selected_objects):
        if obj != root:
            obj.select_set(False)
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -0.01))
    ground = bpy.context.object
    ground.name = "Studio floor"
    ground.data.materials.append(material("Studio graphite", (0.035, 0.039, 0.04), 0.0, 0.75))
    root.select_set(True)
    bpy.context.view_layer.objects.active = root

    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 64
    scene.render.resolution_x = 1400
    scene.render.resolution_y = 1000
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False
    scene.world.color = (0.035, 0.039, 0.04)
    scene.view_settings.view_transform = "AgX"

    cam_data = bpy.data.cameras.new("Hero camera")
    cam = bpy.data.objects.new("Hero camera", cam_data)
    bpy.context.collection.objects.link(cam)
    cam.location = (-6.8, -7.6, 4.1)
    cam.rotation_euler = (Vector((0, 0, 1.18)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 7.4
    scene.camera = cam
    for name, location, energy, size, color in [
        ("Warm key", (-4, -5, 7), 1600, 5.0, (1.0, 0.86, 0.69)),
        ("Cool rim", (4, 4, 5), 1900, 4.0, (0.72, 0.84, 1.0)),
        ("Front fill", (1, -6, 3), 700, 3.0, (1.0, 0.96, 0.88)),
    ]:
        data = bpy.data.lights.new(name, "AREA")
        data.energy = energy
        data.shape = "DISK"
        data.size = size
        data.color = color
        light = bpy.data.objects.new(name, data)
        bpy.context.collection.objects.link(light)
        light.location = location
        light.rotation_euler = (Vector((0, 0, 1.0)) - light.location).to_track_quat("-Z", "Y").to_euler()
    os.makedirs(os.path.dirname(os.path.abspath(args.render)), exist_ok=True)
    scene.render.filepath = os.path.abspath(args.render)
    bpy.ops.render.render(write_still=True)


build(parse_args())
