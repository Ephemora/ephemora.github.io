import argparse
import os
import sys

import bpy
from mathutils import Vector


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--fern", required=True)
    parser.add_argument("--moss", required=True)
    parser.add_argument("--out-dir", default="public/models/forest")
    return parser.parse_args(argv)


def convert(source: str, output: str) -> None:
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(source))
    meshes = [obj for obj in bpy.context.selected_objects if obj.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"No mesh in {source}")
    bpy.ops.object.select_all(action="DESELECT")
    for obj in meshes:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.object
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    minimum_z = min((obj.matrix_world @ Vector(corner)).z for corner in obj.bound_box)
    obj.location.z -= minimum_z
    os.makedirs(os.path.dirname(os.path.abspath(output)), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=os.path.abspath(output), export_format="GLB", use_selection=True, export_apply=True, export_yup=True, export_tangents=True)
    print(f"{output}: {os.path.getsize(os.path.abspath(output))} bytes")


args = parse_args()
convert(args.fern, os.path.join(args.out_dir, "fern.glb"))
convert(args.moss, os.path.join(args.out_dir, "moss.glb"))
