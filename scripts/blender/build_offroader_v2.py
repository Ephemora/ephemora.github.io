#!/usr/bin/env python3
"""EPHEMORA Offroader v2 — original expedition 4x4 in the spirit of a
Defender-Octa-style silhouette, but a fully original procedural asset.

No third-party models, no manufacturer logos or model lettering.
Built entirely from primitives in Blender; deterministic (no seeds, no
randomness, fixed light/camera setup).

Run headless:
    /opt/homebrew/bin/blender -b -P scripts/blender/build_offroader_v2.py -- \
        --out public/models/ephemora-offroader.glb \
        --renders .qoder-scratch/asset-first/vehicle

Contract enforced for src/components/playground/world/models.ts
(createPremiumVehicleModel):
  * one root Empty; meshes parented under it.
  * four child Empties named exactly Wheel_FL / Wheel_FR / Wheel_RL /
    Wheel_RR, wheel axis along +X (spin about local X at runtime),
    each keeping >= 2 mesh children so GLTFLoader materialises them as
    THREE.Group (it only builds a Group for nodes with >1 child).
  * front wheels are FL/FR, front = -Y in Blender (export_yup=True).
  * brake material named exactly "Vermilion recovery".
"""

import argparse
import json
import math
import os
import sys

import bpy
from mathutils import Vector


# --------------------------------------------------------------------------
# helpers
# --------------------------------------------------------------------------

def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="public/models/ephemora-offroader.glb")
    parser.add_argument("--blend", default=".qoder-scratch/asset-first/vehicle/ephemora-offroader-v2.blend")
    parser.add_argument("--report", default=".qoder-scratch/asset-first/vehicle/build-report.json")
    parser.add_argument("--renders", default=".qoder-scratch/asset-first/vehicle")
    parser.add_argument("--no-renders", action="store_true")
    parser.add_argument("--samples", type=int, default=48)
    return parser.parse_args(argv)


def _input(shader, name, value):
    sock = shader.inputs.get(name)
    if sock is not None:
        sock.default_value = value


def material(name, color, metallic=0.0, roughness=0.5, emission=None,
             emission_strength=0.0, alpha=1.0, coat=0.0, ior=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    _input(shader, "Base Color", (*color, 1))
    _input(shader, "Metallic", metallic)
    _input(shader, "Roughness", roughness)
    if coat:
        _input(shader, "Coat Weight", coat)
        _input(shader, "Coat Roughness", 0.12)
    if ior is not None:
        _input(shader, "IOR", ior)
    if emission is not None:
        _input(shader, "Emission Color", (*emission, 1))
        _input(shader, "Emission Strength", emission_strength)
    if alpha < 1.0:
        _input(shader, "Alpha", alpha)
        mat.blend_method = "BLEND"
        mat.show_transparent_back = False
    return mat


def rubber_material(name):
    """Matte rubber with a real micro-relief (procedural bumps -> normal)
    so sidewalls are not dead-smooth plastic."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    shader = nodes.get("Principled BSDF")
    _input(shader, "Base Color", (0.014, 0.015, 0.016, 1))
    _input(shader, "Metallic", 0.0)
    _input(shader, "Roughness", 0.88)
    tex = nodes.new("ShaderNodeTexNoise")
    tex.inputs["Scale"].default_value = 140.0
    tex.inputs["Detail"].default_value = 2.0
    tex.inputs["Roughness"].default_value = 0.55
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.22
    bump.inputs["Distance"].default_value = 0.0025
    links.new(tex.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    return mat


def link_to_collection(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def mesh_object(name, mat, parent, mesh=None):
    if mesh is None:
        mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    if mat is not None:
        obj.data.materials.append(mat)
    link_to_collection(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def from_pydata(name, verts, faces, mat, parent, smooth=True):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v) for v in verts], [], faces)
    mesh.validate()
    mesh.update()
    for poly in mesh.polygons:
        poly.use_smooth = smooth
    return mesh_object(name, mat, parent, mesh)


def poly_prism(name, profile, x_half, mat, parent, z_of=lambda p: p[1], y_of=lambda p: p[0]):
    """Extrude a YZ polygon (list of (y, z)) between x = -x_half..+x_half."""
    verts = [(-x_half, *p) for p in profile] + [(x_half, *p) for p in profile]
    n = len(profile)
    faces = [(i, (i + 1) % n, n + ((i + 1) % n), n + i) for i in range(n)]
    faces.append(tuple(range(n - 1, -1, -1)))
    faces.append(tuple(range(n, 2 * n)))
    return from_pydata(name, verts, faces, mat, parent)


def box(name, center, size, mat, parent, local=False):
    sx, sy, sz = size
    x, y, z = center
    verts = [(a * sx / 2, b * sy / 2, c * sz / 2)
             for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
    # order: (-x,-y,-z) (-x,-y,z) (-x,y,-z) (-x,y,z) (x,-y,-z) (x,-y,z) (x,y,-z) (x,y,z)
    faces = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4),
             (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    if local:
        obj = from_pydata(name, verts, faces, mat, parent)
        obj.location = center
        return obj
    verts = [(x + vx, y + vy, z + vz) for (vx, vy, vz) in verts]
    return from_pydata(name, verts, faces, mat, parent)


def radial_box(name, axis, angle, radius, axial_offset, size, mat, parent):
    """Box of `size` centred at `radius` along its radial direction, swept
    `angle` around the parent origin (wheel spin axis), nudged `axial_offset`
    along the axis. Rotation is baked into vertices (object stays identity)."""
    sx, sy, sz = size
    ca, sa = math.cos(angle), math.sin(angle)
    if axis == "X":   # radial sweep in YZ plane
        def place(vx, vy, vz):
            return (vx + axial_offset, radius * ca - vy * sa - vz * sa,
                    radius * sa + vy * ca + vz * ca)
    elif axis == "Y":  # radial sweep in XZ plane
        def place(vx, vy, vz):
            return (radius * ca + vx * ca - vz * sa, vy + axial_offset,
                    radius * sa + vx * sa + vz * ca)
    else:
        raise ValueError(axis)
    verts = [place(a * sx / 2, b * sy / 2, c * sz / 2)
             for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
    faces = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4),
             (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    return from_pydata(name, verts, faces, mat, parent)


def cyl(name, center, radius, depth, mat, parent, axis="X", verts=48):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=center)
    obj = bpy.context.object
    if axis == "X":
        obj.rotation_euler[1] = math.pi / 2
    elif axis == "Y":
        obj.rotation_euler[0] = math.pi / 2
    if mat is not None:
        obj.data.materials.append(mat)
    for poly in obj.data.polygons:
        poly.use_smooth = verts >= 16 and abs(poly.normal.z) < 0.9
    if parent is not None:
        obj.parent = parent
    return obj


def sphere(name, center, radius, mat, parent, segments=20, rings=12):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=radius, location=center)
    obj = bpy.context.object
    for poly in obj.data.polygons:
        poly.use_smooth = True
    if mat is not None:
        obj.data.materials.append(mat)
    if parent is not None:
        obj.parent = parent
    return obj


def torus(name, center, major, minor, mat, parent, axis="X", major_seg=32, minor_seg=10):
    bpy.ops.mesh.primitive_torus_add(major_segments=major_seg, minor_segments=minor_seg,
                                     major_radius=major, minor_radius=minor, location=center)
    obj = bpy.context.object
    if axis == "X":
        obj.rotation_euler[1] = math.pi / 2
    elif axis == "Y":
        obj.rotation_euler[0] = math.pi / 2
    for poly in obj.data.polygons:
        poly.use_smooth = True
    if mat is not None:
        obj.data.materials.append(mat)
    if parent is not None:
        obj.parent = parent
    return obj


def bevel(obj, width, segments=2, angle_limit=40.0):
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(angle_limit)
    mod.harden_normals = False
    return mod


def weighted_normals(obj):
    mod = obj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
    mod.keep_sharp = True
    return mod


def mirror_x(obj):
    """Add a mirror modifier across the YZ plane (keep local X origin at 0)."""
    mod = obj.modifiers.new("Mirror", "MIRROR")
    mod.use_axis = (True, False, False)
    mod.use_clip = False
    return mod


def set_location(obj, x, y, z):
    obj.location = (x, y, z)


# --------------------------------------------------------------------------
# shared dimensions (metres) — adapted to physics + camera, do not change
# --------------------------------------------------------------------------

AXLE_Y = 1.16            # front axle at y=-1.16, rear at +1.16 (wheelbase 2.45)
WHEEL_X = 1.00           # wheel centre plane |x| = 1.00 (outer face 1.16)
TIRE_R = 0.44
TIRE_W = 0.32
RIM_R = 0.255
WHEEL_Z = TIRE_R

FRONT_REACH = 1.88       # painted body front face
REAR_REACH = 2.10        # tailgate outer face
BODY_HALF_W = 0.945      # painted body side -> width 1.89, cladding to ~2.05
SHOULDER_Z = 1.30
HOOD_Z = 1.34
COWL_Z = 1.385
ROOF_Z = 1.88
GLASS_TOP = 1.86


# --------------------------------------------------------------------------
# build
# --------------------------------------------------------------------------

def make_materials():
    return {
        "paint": material("Ephemora Olive Drab", (0.115, 0.128, 0.063), metallic=0.0,
                          roughness=0.55, coat=0.22),
        "sand": material("Sand Heritage", (0.265, 0.235, 0.150), metallic=0.0,
                         roughness=0.62, coat=0.08),
        "cladding": material("Basalt Cladding", (0.010, 0.012, 0.013), metallic=0.0,
                             roughness=0.86),
        "dark": material("Slate Hardware", (0.014, 0.017, 0.020), metallic=0.08,
                         roughness=0.78),
        "rubber": rubber_material("Terrain Rubber"),
        "skid": material("Glacier Skidplate", (0.150, 0.160, 0.168), metallic=0.45,
                         roughness=0.55),
        "alloy": material("Brushed Alloy", (0.34, 0.35, 0.36), metallic=0.95,
                          roughness=0.28, coat=0.25),
        "steel": material("Steel Black", (0.055, 0.062, 0.068), metallic=0.50,
                          roughness=0.52),
        "chrome": material("Brightwork Chrome", (0.55, 0.56, 0.57), metallic=1.0,
                           roughness=0.10),
        "glass": material("Smoked Glazing", (0.055, 0.070, 0.048), metallic=0.02,
                          roughness=0.06, alpha=0.40, ior=1.45),
        "lamp": material("Daylight Optic", (0.62, 0.60, 0.52), metallic=0.0,
                         roughness=0.22),
        "tail": material("Ember Tail", (0.35, 0.03, 0.02), metallic=0.0,
                         roughness=0.35, emission=(0.85, 0.06, 0.03), emission_strength=0.30),
        "brake": material("Vermilion recovery", (0.55, 0.085, 0.045), metallic=0.25,
                          roughness=0.38),
        "accent": material("Amber Signal", (0.45, 0.14, 0.02), metallic=0.0,
                           roughness=0.30, emission=(1.0, 0.35, 0.05), emission_strength=0.7),
        "mud": material("Dried Mud", (0.115, 0.082, 0.052), metallic=0.0, roughness=0.96),
        "interior": material("Charcoal Interior", (0.030, 0.032, 0.032), metallic=0.0,
                             roughness=0.92),
        "cluster": material("Instrument Glow", (0.010, 0.013, 0.014), metallic=0.0,
                            roughness=0.35, emission=(0.55, 0.82, 0.95),
                            emission_strength=2.0),
    }


def build_body(mats, root):
    # main tub: body sides end at the belt line; the greenhouse is a
    # separate frame + glass assembly (see build_glazing)
    profile = [
        (-FRONT_REACH, 0.62),
        (-FRONT_REACH, SHOULDER_Z),
        (-1.72, HOOD_Z + 0.04),
        (-0.72, COWL_Z),
        # Lower door belt leaves a generous glazed greenhouse, like the
        # squared expedition reference, without changing the hardpoint layout.
        (-0.66, 1.30),
        (1.94, 1.30),
        (2.02, 1.34),
        (REAR_REACH, 1.24),
        (REAR_REACH, 0.62),
    ]
    tub = poly_prism("Body Tub", profile, BODY_HALF_W, mats["paint"], root)
    bevel(tub, 0.030, 2)
    weighted_normals(tub)

    # roof skin, slightly proud
    roof = box("Roof Skin", (0, 0.75, ROOF_Z + 0.035), (1.96, 2.34, 0.09), mats["sand"], root)
    bevel(roof, 0.035, 2)
    weighted_normals(roof)

    # belt line shoulder crease along each side
    for side in (-1, 1):
        crease = box(f"Shoulder Crease {side}", (side * 0.955, 0.66, 1.285),
                     (0.030, 2.40, 0.065), mats["paint"], root)
        bevel(crease, 0.018, 1)
        weighted_normals(crease)

    # Subtle thin heritage pinstripe; body sides remain predominantly olive.
    for side in (-1, 1):
        stripe = box(f"Heritage Stripe {side}", (side * 0.952, 0.13, 1.255),
                     (0.012, 2.70, 0.025), mats["sand"], root)
        bevel(stripe, 0.006, 1)

    # The raised bonnet centre carries the sand camo, exactly like the
    # reference: one broad panel, not a stripe.
    dome = box("Hood Dome", (0, -1.24, HOOD_Z + 0.045), (1.26, 0.98, 0.055), mats["sand"], root)
    bevel(dome, 0.035, 2)
    weighted_normals(dome)
    for index in range(6):
        cyl(f"Hood Rivet {index}",
            (-0.21 + index * 0.084, -1.71, HOOD_Z + 0.078), 0.014, 0.012,
            mats["dark"], root, axis="Z", verts=12)
    for side in (-1, 1):
        wing_sand = box(f"Wing Sand Panel {side}", (side * 0.79, -1.30, HOOD_Z + 0.050),
                        (0.26, 0.55, 0.012), mats["sand"], root)
        bevel(wing_sand, 0.008, 1)
    # hood heat vents
    for side in (-1, 1):
        vent = box(f"Hood Vent {side}", (side * 0.36, -0.88, 1.405), (0.22, 0.15, 0.025),
                   mats["dark"], root)
        bevel(vent, 0.008, 1)

    # lower cladding skins (rockers + lower sides), matte, four pieces
    for side in (-1, 1):
        rocker = box(f"Rocker Cladding {side}", (side * 0.955, 0.0, 0.725),
                     (0.05, 1.90, 0.235), mats["cladding"], root)
        bevel(rocker, 0.03, 2)
        weighted_normals(rocker)
        front_apron = box(f"Front Apron {side}", (side * 0.960, -1.55, 0.745),
                          (0.04, 0.66, 0.255), mats["cladding"], root)
        bevel(front_apron, 0.025, 2)
        weighted_normals(front_apron)
        rear_apron = box(f"Rear Apron {side}", (side * 0.960, 1.62, 0.745),
                         (0.04, 0.90, 0.255), mats["cladding"], root)
        bevel(rear_apron, 0.025, 2)
        weighted_normals(rear_apron)

    # doors: shut-line grooves (thin dark slats slightly proud of the skin)
    for side in (-1, 1):
        for y in (-0.66, 0.40, 1.28):
            seam = box(f"Door Seam {side} {y}", (side * 0.952, y, 0.965),
                       (0.010, 0.012, 0.57), mats["dark"], root)
            bevel(seam, 0.006, 1)
        # visible door hinge clusters (Defender hint)
        for y in (-0.34, 0.62):
            hinge = box(f"Hinge {side} {y}", (side * 0.958, y, 1.20),
                        (0.016, 0.045, 0.10), mats["dark"], root)
            bevel(hinge, 0.008, 1)

    # front + rear lower protection / skid surfaces
    under = box("Underbody Shield", (0, 0.10, 0.455), (1.50, 3.30, 0.09), mats["dark"], root)
    bevel(under, 0.02, 1)
    front_skid = box("Front Skidplate", (0, -1.90, 0.50), (1.16, 0.42, 0.24), mats["skid"], root)
    bevel(front_skid, 0.03, 2)
    weighted_normals(front_skid)
    rear_skid = box("Rear Skidplate", (0, 1.96, 0.52), (1.16, 0.34, 0.18), mats["skid"], root)
    bevel(rear_skid, 0.03, 2)
    weighted_normals(rear_skid)


def build_glazing(mats, root):
    """Greenhouse as an explicit frame + thick glass panes. The lower body
    prism stops at the belt line, so the glass sits in real openings."""
    belt, header_z = 1.50, 1.855
    for side in (-1, 1):
        # A-pillar: swept back, wraps windshield edge
        a_p = box(f"A Pillar {side}", (side * 0.918, -0.505, 1.665),
                  (0.075, 0.150, 0.52), mats["paint"], root, local=True)
        a_p.rotation_euler[0] = math.radians(-24)
        bevel(a_p, 0.02, 1)
        # D-pillar (rear corner post)
        d_p = box(f"D Pillar {side}", (side * 0.918, 1.905, 1.555),
                  (0.075, 0.190, 0.60), mats["paint"], root)
        bevel(d_p, 0.02, 1)
        # top side rail under the roof
        rail = box(f"Header Rail {side}", (side * 0.918, 0.70, header_z + 0.015),
                   (0.060, 2.62, 0.10), mats["paint"], root)
        bevel(rail, 0.02, 1)
        # B-pillar between front and rear doors
        b_p = box(f"B Pillar {side}", (side * 0.928, 0.395, 1.555),
                  (0.065, 0.110, 0.55), mats["dark"], root)
        bevel(b_p, 0.016, 1)
        # side glass: thick panes sitting flush in the openings
        for tag, y, ysize in (("Front", -0.06, 0.82), ("Rear", 1.145, 1.32)):
            pane = box(f"{tag} Side Glass {side}", (side * 0.913, y, 1.555),
                       (0.048, ysize, 0.55), mats["glass"], root)
            bevel(pane, 0.014, 1, angle_limit=60)
    # front header across the windshield top
    fh = box("Front Header", (0, -0.400, header_z + 0.015), (1.88, 0.140, 0.10),
             mats["paint"], root)
    bevel(fh, 0.02, 1)
    # rear header
    rh = box("Rear Header", (0, 1.955, header_z + 0.015), (1.88, 0.140, 0.10),
             mats["paint"], root)
    bevel(rh, 0.02, 1)
    # windshield: flat, near-vertical, follows the -24 deg rake
    shield = box("Windshield", (0, -0.500, 1.660), (1.74, 0.050, 0.50),
                 mats["glass"], root, local=True)
    shield.rotation_euler[0] = math.radians(-24)
    bevel(shield, 0.016, 1, angle_limit=60)
    # rear glass in the tailgate
    rear_win = box("Rear Glass", (0, 2.045, 1.655), (1.70, 0.050, 0.34), mats["glass"], root)
    bevel(rear_win, 0.014, 1, angle_limit=60)


def build_front(mats, root):
    # bumper body
    bumper = box("Front Bumper", (0, -2.06, 0.86), (2.08, 0.32, 0.38), mats["cladding"], root)
    bevel(bumper, 0.05, 2)
    weighted_normals(bumper)
    # bumper upper shoulder steps
    for side in (-1, 1):
        step = box(f"Bumper Step {side}", (side * 0.76, -2.04, 0.93),
                   (0.50, 0.28, 0.11), mats["cladding"], root)
        bevel(step, 0.03, 2)
    # grille frame + fine vertical louvres (own slat signature)
    frame = box("Grille Frame", (0, -1.895, 1.16), (1.28, 0.075, 0.34), mats["dark"], root)
    bevel(frame, 0.02, 1)
    for index in range(9):
        x = (index - 4) * 0.128
        slat = box(f"Grille Slat {index}", (x, -1.945, 1.16), (0.050, 0.045, 0.25),
                   mats["steel"], root)
        bevel(slat, 0.010, 1)
    for index, z in enumerate((1.055, 1.265)):
        rail = box(f"Grille Mesh Rail {index}", (0, -1.975, z), (1.08, 0.025, 0.018),
                   mats["dark"], root)
        bevel(rail, 0.006, 1)
    # One large protected round headlamp per side, plus amber corner markers.
    for side in (-1, 1):
        x = side * 0.765
        radius = 0.132
        y = -1.945
        z = 1.185
        cyl(f"Headlight Bezel {side}", (x, y, z), radius + 0.032, 0.055,
            mats["dark"], root, axis="Y", verts=36)
        lens = cyl(f"Headlight Lens {side}", (x, y - 0.028, z), radius, 0.022,
                   mats["lamp"], root, axis="Y", verts=36)
        lens.rotation_euler[0] = math.pi / 2
        cyl(f"Headlight Hub {side}", (x, y - 0.018, z), radius * 0.34, 0.020,
            mats["dark"], root, axis="Y", verts=24)
        torus(f"Headlight Ring {side}", (x, y - 0.042, z), radius + 0.008, 0.014,
              mats["alloy"], root, axis="Y")
        visor = box(f"Headlight Visor {side}", (x, -1.995, z + radius + 0.045),
                    (radius * 2.3, 0.13, 0.035), mats["cladding"], root)
        bevel(visor, 0.012, 1)
        marker = box(f"Amber Marker {side}", (side * 0.98, -1.982, 1.20),
                     (0.095, 0.035, 0.12), mats["accent"], root)
        bevel(marker, 0.018, 2)
        # indicator pod in bumper corner
        pod = box(f"Indicator {side}", (side * 0.955, -2.165, 0.92),
                  (0.20, 0.06, 0.10), mats["accent"], root)
        bevel(pod, 0.018, 1)
        # recovery shackle on skidplate
        shackle = torus(f"Recovery Shackle {side}", (side * 0.86, -2.245, 0.88),
                        0.075, 0.021, mats["brake"], root, axis="Y")
        shackle.rotation_euler[0] = math.radians(90)
    # bull bar hoop (own design), standing in front of the bumper at y=-2.32
    hoop_pts = [(-0.62, 1.02), (-0.66, 1.38), (-0.40, 1.545), (0.40, 1.545),
                (0.66, 1.38), (0.62, 1.02)]
    for i in range(len(hoop_pts) - 1):
        (x0, z0), (x1, z1) = hoop_pts[i], hoop_pts[i + 1]
        length = math.hypot(x1 - x0, z1 - z0)
        seg = cyl(f"Bullbar Seg {i}", ((x0 + x1) / 2, -2.32, (z0 + z1) / 2),
                  0.048, length, mats["dark"], root, axis="X", verts=16)
        # depth axis (local Z) must map to (dx, 0, dz): rotY(theta) maps Z to
        # (sin, 0, cos)
        seg.rotation_euler[1] = math.atan2(x1 - x0, z1 - z0)
    # vertical bullbar uprights to the bumper
    for side in (-1, 1):
        up = cyl(f"Bullbar Upright {side}", (side * 0.62, -2.30, 0.95), 0.048, 0.30,
                 mats["dark"], root, axis="Z", verts=16)
        up.rotation_euler[1] = 0.0
    # Exposed expedition winch with a cable drum and four-roller fairlead.
    cyl("Winch Drum", (0, -2.205, 0.80), 0.105, 0.52, mats["steel"], root,
        axis="X", verts=32)
    for side in (-1, 1):
        cyl(f"Winch Flange {side}", (side * 0.28, -2.205, 0.80), 0.135, 0.035,
            mats["dark"], root, axis="X", verts=32)
    for index, z in enumerate((0.70, 0.90)):
        cyl(f"Fairlead Roller H {index}", (0, -2.305, z), 0.034, 0.44,
            mats["alloy"], root, axis="X", verts=20)
    for side in (-1, 1):
        cyl(f"Fairlead Roller V {side}", (side * 0.22, -2.305, 0.80), 0.034, 0.20,
            mats["alloy"], root, axis="Z", verts=20)
    fairlead = box("Winch Fairlead", (0, -2.315, 0.80), (0.53, 0.045, 0.26), mats["dark"], root)
    bevel(fairlead, 0.018, 1)
    cyl("Winch Cable", (0, -2.355, 0.64), 0.010, 0.11, mats["steel"], root,
        axis="Z", verts=12)
    torus("Winch Hook", (0, -2.355, 0.55), 0.036, 0.010, mats["brake"], root,
          axis="Y", major_seg=20, minor_seg=8)


def build_rear(mats, root):
    bumper = box("Rear Bumper", (0, 2.18, 0.80), (2.06, 0.28, 0.34), mats["cladding"], root)
    bevel(bumper, 0.045, 2)
    weighted_normals(bumper)
    # tailgate panel carrying the spare
    gate = box("Tailgate", (0, 2.075, 1.48), (1.72, 0.13, 0.98), mats["paint"], root)
    bevel(gate, 0.03, 2)
    weighted_normals(gate)
    for side in (-1, 1):
        # vertical light bars, own signature
        bar = box(f"Tail Light Bar {side}", (side * 0.855, 2.115, 1.42),
                  (0.115, 0.055, 0.52), mats["tail"], root)
        bevel(bar, 0.018, 1)
        frame = box(f"Tail Light Frame {side}", (side * 0.855, 2.10, 1.42),
                    (0.155, 0.045, 0.60), mats["dark"], root)
        bevel(frame, 0.02, 1)
        handle = box(f"Grab Handle {side}", (side * 0.985, 0.66, 1.30),
                     (0.05, 0.22, 0.05), mats["dark"], root)
        bevel(handle, 0.014, 1)
        hinge = box(f"Tailgate Hinge {side}", (side * 0.90, 2.03, 1.75),
                    (0.05, 0.06, 0.16), mats["dark"], root)
        bevel(hinge, 0.01, 1)
    # numberplate-style dark plate (no brand, no text)
    plate = box("Rear Plate", (0.30, 2.13, 1.06), (0.34, 0.03, 0.16), mats["dark"], root)
    bevel(plate, 0.008, 1)


def build_wheels(mats, root):
    positions = {
        "Wheel_FL": (-WHEEL_X, -AXLE_Y, WHEEL_Z),
        "Wheel_FR": (WHEEL_X, -AXLE_Y, WHEEL_Z),
        "Wheel_RL": (-WHEEL_X, AXLE_Y, WHEEL_Z),
        "Wheel_RR": (WHEEL_X, AXLE_Y, WHEEL_Z),
    }
    for name, loc in positions.items():
        side = -1 if loc[0] < 0 else 1
        pivot = bpy.data.objects.new(name, None)
        link_to_collection(pivot)
        pivot.location = loc
        pivot.parent = root

        tread = build_tread(name + "_Tread", mats["rubber"], pivot)
        build_rim(name, side, mats, pivot)

        # hub cap + logo button live with the rim already; add centre cap
        cap = cyl(name + "_HubCap", (side * TIRE_W / 2 - side * 0.012, 0, 0), 0.085, 0.035,
                  mats["dark"], pivot, axis="X", verts=28)
        disc = cyl(name + "_HubButton", (side * TIRE_W / 2 + 0.006, 0, 0), 0.045, 0.012,
                   mats["chrome"], pivot, axis="X", verts=20)
    return list(positions)


def build_tread(name, rubber, parent):
    """All-terrain tyre: continuous casing + chunky staggered lugs +
    bevelled shoulders, one mesh, 128 radial steps."""
    steps = 128
    half_w = TIRE_W / 2
    verts = []
    faces = []

    def ring(width, radius):
        base = len(verts)
        for s in range(steps):
            a = math.tau * s / steps
            verts.append((width, radius * math.cos(a), radius * math.sin(a)))
        return base

    def band(r0, r1):
        for s in range(steps):
            faces.append((r0 + s, r0 + (s + 1) % steps, r1 + (s + 1) % steps, r1 + s))

    bead_l = ring(-(half_w - 0.050), TIRE_R - 0.075)
    shld_l = ring(-(half_w - 0.010), TIRE_R - 0.020)
    shld_r = ring(half_w - 0.010, TIRE_R - 0.020)
    bead_r = ring(half_w - 0.050, TIRE_R - 0.075)
    crown = ring(0.0, TIRE_R)
    band(bead_l, shld_l)
    band(shld_l, crown)
    band(crown, shld_r)
    band(shld_r, bead_r)

    # Close both sidewalls with a full rubber annulus. Without these faces the
    # tire is only a set of circumferential bands and renders as an open hoop.
    side_segments = 64
    for side in (-1, 1):
        outer, inner = [], []
        x = side * half_w
        for index in range(side_segments):
            angle = math.tau * index / side_segments
            outer.append(len(verts))
            verts.append((x, (TIRE_R - 0.020) * math.cos(angle),
                          (TIRE_R - 0.020) * math.sin(angle)))
        for index in range(side_segments):
            angle = math.tau * index / side_segments
            inner.append(len(verts))
            verts.append((x, (RIM_R - 0.006) * math.cos(angle),
                          (RIM_R - 0.006) * math.sin(angle)))
        for index in range(side_segments):
            nxt = (index + 1) % side_segments
            face = (outer[index], outer[nxt], inner[nxt], inner[index])
            faces.append(face if side > 0 else tuple(reversed(face)))

    # Large, closed, staggered A/T tread blocks. These need real thickness;
    # a single quad per lug is back-face culled in the runtime and looks bald.
    def tread_block(angle, center_x, width, tangential, radial):
        base = len(verts)
        r_center = TIRE_R + radial * 0.46
        for x_sign, tangent_sign, radial_sign in (
            (-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1),
            (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1),
        ):
            x = center_x + x_sign * width * 0.5
            tangent = tangent_sign * tangential * 0.5
            radius = r_center + radial_sign * radial * 0.5
            y = tangent * math.cos(angle) - radius * math.sin(angle)
            z = tangent * math.sin(angle) + radius * math.cos(angle)
            verts.append((x, y, z))
        faces.extend((
            (base, base + 3, base + 2, base + 1),
            (base + 4, base + 5, base + 6, base + 7),
            (base, base + 1, base + 5, base + 4),
            (base + 1, base + 2, base + 6, base + 5),
            (base + 2, base + 3, base + 7, base + 6),
            (base + 3, base, base + 4, base + 7),
        ))

    lug_groups = 24
    for g in range(lug_groups):
        base_angle = math.tau * g / lug_groups
        for row, center_x in enumerate((-0.075, 0.075)):
            angle = base_angle + row * math.pi / lug_groups
            tread_block(angle, center_x, 0.135, 0.090, 0.034)
        # shoulder lugs wrap the sidewall so the tyre reads chunky in profile
        for center_x in (-0.143, 0.143):
            angle = base_angle + 0.5 * math.pi / lug_groups
            tread_block(angle, center_x, 0.055, 0.105, 0.042)
    # Raised rubber bead gives the sidewall a readable edge against the rim.
    for side in (-1, 1):
        torus(f"{name}_Sidewall_Bead_{side}",
              (side * (half_w - 0.004), 0, 0), 0.315, 0.009,
              rubber, parent, axis="X", major_seg=48, minor_seg=8)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.validate()
    for poly in mesh.polygons:
        poly.use_smooth = False
    mesh.update()
    obj = mesh_object(name, rubber, parent, mesh)
    bevel(obj, 0.010, 1, angle_limit=50)
    weighted_normals(obj)
    return obj


def build_rim(name, side, mats, pivot):
    outer_x = side * (TIRE_W / 2 - 0.052)
    # barrel
    barrel = cyl(name + "_Barrel", (0, 0, 0), RIM_R - 0.006, TIRE_W - 0.10, mats["dark"], pivot,
                 axis="X", verts=40)
    # outer face plate
    face_x = side * (TIRE_W / 2 - 0.048)
    face = cyl(name + "_Face", (face_x, 0, 0), RIM_R, 0.030, mats["steel"], pivot, axis="X", verts=40)
    lip = torus(name + "_Lip", (face_x + side * 0.012, 0, 0), RIM_R - 0.012, 0.020,
                mats["steel"], pivot, axis="X")
    # Six recessed lug pockets give the steel wheel a simple expedition look.
    for index in range(6):
        ang = math.tau * index / 6
        cyl(f"{name}_Vent_{index}",
            (face_x + side * 0.018, (RIM_R - 0.093) * math.cos(ang), (RIM_R - 0.093) * math.sin(ang)),
            0.028, 0.012, mats["dark"], pivot, axis="X", verts=16)
    torus(name + "_Beadlock_Ring", (face_x + side * 0.034, 0, 0), RIM_R - 0.048,
          0.015, mats["steel"], pivot, axis="X", major_seg=40, minor_seg=8)
    for index in range(8):
        ang = math.tau * index / 8
        cyl(f"{name}_Beadlock_{index}",
            (face_x + side * 0.044,
             (RIM_R - 0.048) * math.cos(ang), (RIM_R - 0.048) * math.sin(ang)),
            0.0110, 0.018, mats["alloy"], pivot, axis="X", verts=10)
    # inner disc to close the barrel visually
    inner = cyl(name + "_Inner", (-side * (TIRE_W / 2 - 0.075), 0, 0), RIM_R - 0.015, 0.020,
                mats["dark"], pivot, axis="X", verts=32)


def build_arches(mats, root):
    """Sculpted half-round fender lips with proper tyre clearance."""
    segments = 16
    inner_radius, outer_radius = 0.49, 0.56
    # Bodywork is raised by 0.12 m later; start the arch at 0.32 m so its
    # final centre aligns with the fixed 0.44 m wheel pivot.
    z_center = 0.32
    for side in (-1, 1):
        for axle, y_center in (("Front", -AXLE_Y), ("Rear", AXLE_Y)):
            x_inner, x_outer = side * 1.000, side * 1.205
            vertices, faces = [], []
            for x in (x_inner, x_outer):
                for radius in (inner_radius, outer_radius):
                    for index in range(segments + 1):
                        angle = math.pi * index / segments
                        vertices.append((x,
                                         y_center + radius * math.cos(angle),
                                         z_center + radius * math.sin(angle)))
            row = segments + 1
            # side surfaces; winding faces outward on both vehicle flanks
            for plane in range(2):
                base = plane * 2 * row
                for index in range(segments):
                    face = (base + index, base + row + index,
                            base + row + index + 1, base + index + 1)
                    faces.append(face if side > 0 else tuple(reversed(face)))
            # radial thickness of the flare, closed at both edges
            for radius_row in range(2):
                base = radius_row * row
                other = 2 * row + base
                for index in range(segments):
                    faces.append((base + index, base + index + 1,
                                  other + index + 1, other + index))
            for index in (0, segments):
                inner = index
                outer = row + index
                inner_back = 2 * row + index
                outer_back = 3 * row + index
                faces.append((inner, outer, outer_back, inner_back))
            mesh = bpy.data.meshes.new(f"{axle} Fender Mesh {side}")
            mesh.from_pydata(vertices, [], faces)
            mesh.validate()
            mesh.update()
            flare = mesh_object(f"{axle} Sculpted Fender {side}", mats["paint"], root, mesh)
            bevel(flare, 0.012, 2)
            weighted_normals(flare)
            # restrained exposed fasteners trace the crown instead of a boxy row
            for index in (2, 5, 8, 11, 14):
                angle = math.pi * index / segments
                cyl(f"{axle} Fender Bolt {side} {index}",
                    (side * 1.212,
                     y_center + 0.548 * math.cos(angle),
                     z_center + 0.548 * math.sin(angle) + 0.12),
                    0.017, 0.016, mats["dark"], root, axis="X", verts=6)


def build_roof(mats, root):
    top = ROOF_Z + 0.08
    for side in (-1, 1):
        rail = box(f"Roof Rail {side}", (side * 0.885, 0.74, top + 0.028),
                   (0.052, 2.12, 0.052), mats["dark"], root)
        bevel(rail, 0.02, 1)
        for y in (-0.20, 1.66):
            foot = box(f"Rail Foot {side} {y}", (side * 0.885, y, top + 0.005),
                       (0.08, 0.10, 0.06), mats["dark"], root)
    # six round expedition spot lamps on a black cross tube
    cyl("Lamp Cross Tube", (0, -0.300, top + 0.115), 0.028, 1.34, mats["dark"], root,
        axis="X", verts=14)
    for side in (-1, 1):
        mount = box(f"Lamp Mount {side}", (side * 0.66, -0.285, top + 0.060),
                    (0.055, 0.14, 0.115), mats["dark"], root)
        bevel(mount, 0.008, 1)
    for index in range(6):
        x = (index - 2.5) * 0.210
        cyl(f"Spot Housing {index}", (x, -0.342, top + 0.115), 0.078, 0.110,
            mats["dark"], root, axis="Y", verts=24)
        cyl(f"Spot Lens {index}", (x, -0.401, top + 0.115), 0.062, 0.022,
            mats["lamp"], root, axis="Y", verts=24)
        torus(f"Spot Bezel {index}", (x, -0.400, top + 0.115), 0.068, 0.011,
              mats["dark"], root, axis="Y")
    # expedition platform spanning between the roof rails
    platform_z = top + 0.12
    for index in range(7):
        y = -0.12 + index * 0.30
        slat = box(f"Rack Slat {index}", (0, y, platform_z), (1.58, 0.055, 0.035), mats["dark"], root)
        bevel(slat, 0.010, 1)
    for side in (-1, 1):
        rail = box(f"Rack Side Rail {side}", (side * 0.78, 0.73, platform_z + 0.045),
                   (0.040, 2.08, 0.055), mats["dark"], root)
        bevel(rail, 0.016, 1)
    # sand jerry cans strapped to the rear of the platform
    for index, x in enumerate((-0.34, 0.0, 0.34)):
        can = box(f"Jerry Can {index}", (x, 1.46, platform_z + 0.155),
                  (0.175, 0.33, 0.30), mats["sand"], root)
        bevel(can, 0.012, 2)
        cyl(f"Jerry Cap {index}", (x, 1.51, platform_z + 0.315), 0.032, 0.030,
            mats["dark"], root, axis="Z", verts=12)
        strap = box(f"Jerry Strap {index}", (x, 1.283, platform_z + 0.157),
                    (0.185, 0.022, 0.312), mats["dark"], root)
        bevel(strap, 0.004, 1)
    # Keep the roof platform clean and low; the reference-like silhouette is
    # defined by the rack and six rectangular lamps, not cargo stacked above it.
    # aerial
    mast = cyl("Antenna", (0.72, 1.72, top + 0.20), 0.008, 0.28, mats["dark"], root,
               axis="Z", verts=8)


def build_details(mats, root):
    # mirrors on A-pillar
    for side in (-1, 1):
        stalk = box(f"Mirror Stalk {side}", (side * 0.995, -0.48, 1.60),
                    (0.16, 0.05, 0.045), mats["dark"], root)
        housing = box(f"Mirror Housing {side}", (side * 1.135, -0.47, 1.615),
                      (0.135, 0.235, 0.150), mats["cladding"], root)
        bevel(housing, 0.03, 2)
        weighted_normals(housing)
        glass = box(f"Mirror Glass {side}", (side * 1.065, -0.475, 1.615),
                    (0.02, 0.19, 0.11), mats["glass"], root)
    # snorkel on the right A-pillar, continuous duct
    sn_base = box("Snorkel Base", (0.985, -0.84, 1.00), (0.06, 0.15, 0.80), mats["cladding"], root)
    bevel(sn_base, 0.02, 1)
    sn_mid = box("Snorkel Mid", (0.985, -0.64, 1.46), (0.065, 0.20, 0.24), mats["cladding"], root)
    bevel(sn_mid, 0.02, 1)
    sn_head = box("Snorkel Head", (0.985, -0.50, 1.70), (0.075, 0.34, 0.24), mats["cladding"], root)
    bevel(sn_head, 0.025, 1)
    sn_cap = box("Snorkel Flip", (0.985, -0.60, 1.845), (0.08, 0.26, 0.035), mats["dark"],
                 root, local=True)
    sn_cap.rotation_euler[0] = math.radians(-20)
    # side-exit exhaust (Octa signature): twin short stacks behind the doors
    for side in (-1, 1):
        for dy in (-0.055, 0.055):
            pipe = cyl(f"Exhaust Pipe {side} {dy}", (side * 1.00, 1.08 + dy, 0.64),
                       0.035, 0.30, mats["skid"], root, axis="Y", verts=20)
            tip = cyl(f"Exhaust Tip {side} {dy}", (side * 1.00, 1.27 + dy, 0.64),
                      0.040, 0.09, mats["dark"], root, axis="Y", verts=20)
        # tubular rock slider with three braced mounts replaces the road-car step
        cyl(f"Rock Slider Rail {side}", (side * 1.075, 0.03, 0.53), 0.045, 1.55,
            mats["dark"], root, axis="Y", verts=16)
        for index, y in enumerate((-0.53, 0.03, 0.59)):
            cyl(f"Rock Slider Brace {side} {index}", (side * 1.02, y, 0.60), 0.024, 0.22,
                mats["dark"], root, axis="X", verts=12)
    # fuel filler flap
    flap = box("Fuel Flap", (-0.952, 1.05, 1.35), (0.03, 0.16, 0.14), mats["paint"], root)
    bevel(flap, 0.012, 1)
    # windshield wipers, raked like the glass
    for side in (-1, 1):
        arm = box(f"Wiper {side}", (side * 0.30, -0.63, 1.50), (0.030, 0.028, 0.38),
                  mats["dark"], root, local=True)
        arm.rotation_euler[0] = math.radians(-24)
        bevel(arm, 0.006, 1)
        bevel(arm, 0.006, 1)
    # rear tow hooks
    for side in (-1, 1):
        hook = box(f"Tow Hook {side}", (side * 0.55, 2.27, 0.66), (0.09, 0.16, 0.09),
                   mats["brake"], root)
        bevel(hook, 0.02, 1)
    # mud flaps behind all four wheels: rubber curtains, slightly flared so
    # they read as flexible in motion rather than painted-on panels
    for side in (-1, 1):
        for front in (True, False):
            axle = -AXLE_Y if front else AXLE_Y
            flap = box(f"Mud Flap {side} {'F' if front else 'R'}",
                       (side * (WHEEL_X + 0.045), axle + (0.46 if front else 0.50), 0.33),
                       (0.21, 0.016, 0.30), mats["rubber"], root)
            flap.rotation_euler[1] = math.radians(side * 7)
            flap.rotation_euler[0] = math.radians(-6 if front else 6)
            bracket = box(f"Flap Bracket {side} {'F' if front else 'R'}",
                          (side * (WHEEL_X + 0.045), axle + (0.46 if front else 0.50), 0.475),
                          (0.19, 0.02, 0.03), mats["dark"], root)
    # rear access ladder on the left tailgate: expedition-defining, and the
    # dark stiles break up the broad rear face the camera sees in chase view.
    # It stands proud of the rear bumper (which protrudes to y = 2.35) and
    # bolts back onto the tailgate face, exactly like the real standoff rails.
    for rung in range(6):
        z = 0.62 + rung * 0.155
        step = box(f"Ladder Rung {rung}", (-0.60, 2.365, z), (0.62, 0.022, 0.022),
                   mats["dark"], root)
    for stile in (-1, 1):
        stile_obj = box(f"Ladder Stile {stile}", (-0.60 + stile * 0.29, 2.36, 1.00),
                        (0.035, 0.020, 0.86), mats["dark"], root)
        bevel(stile_obj, 0.006, 1)
        foot = box(f"Ladder Foot {stile}", (-0.60 + stile * 0.29, 2.25, 0.46),
                   (0.05, 0.24, 0.05), mats["skid"], root)
    # bonnet retention straps: the one heritage cue every restomod Defender
    # gets — two straps across the hood dome with brightwork buckles
    for strap_y in (-1.46, -1.04):
        strap = box(f"Bonnet Strap {strap_y}", (0, strap_y, HOOD_Z + 0.085),
                    (1.38, 0.045, 0.018), mats["dark"], root)
        bevel(strap, 0.006, 1)
        for side in (-1, 1):
            buckle = box(f"Strap Buckle {strap_y} {side}",
                         (side * 0.60, strap_y, HOOD_Z + 0.092),
                         (0.10, 0.055, 0.012), mats["chrome"], root)


def build_spare(mats, root):
    pivot = bpy.data.objects.new("Spare_Wheel", None)
    link_to_collection(pivot)
    # Side-mounted rear spare, built from the same closed, treaded geometry
    # as the road wheels. All four runtime wheel pivots remain untouched.
    pivot.location = (1.12, 1.82, 1.48)
    pivot.parent = root
    build_tread("Spare_Tread", mats["rubber"], pivot)
    build_rim("Spare", 1, mats, pivot)
    cyl("Spare_HubCap", (TIRE_W / 2 - 0.012, 0, 0), 0.085, 0.035,
        mats["dark"], pivot, axis="X", verts=28)
    cyl("Spare_HubButton", (TIRE_W / 2 + 0.006, 0, 0), 0.045, 0.012,
        mats["chrome"], pivot, axis="X", verts=20)
    carrier = box("Spare_Carrier", (1.00, 1.82, 1.48), (0.09, 0.72, 0.72), mats["dark"], root)
    bevel(carrier, 0.02, 1)


def build_interior(mats, root):
    """Cockpit designed around the runtime driver eye at Blender
    (+0.34, -0.04, 1.38) looking -Y (group space: x=-0.34, y=1.38, z=-0.04).
    Everything the cockpit camera needs sits forward of y=-0.30 and below
    the eye line so the frame reads as an interior, not a black box."""
    # cabin floor: the tub is open at the top, so the floor is an explicit skin
    floor = poly_prism("Cabin Floor", [(-0.86, 0.70), (1.30, 0.70), (1.30, 0.78),
                                       (-0.86, 0.78)], 0.92, mats["interior"], root)
    # dashboard core + padded cap, top surface stays below the eye line
    dash = box("Dashboard", (0, -0.56, 0.99), (1.72, 0.46, 0.28), mats["interior"], root)
    bevel(dash, 0.035, 2)
    weighted_normals(dash)
    pad = box("Dash Pad", (0, -0.58, 1.155), (1.70, 0.40, 0.05), mats["interior"], root)
    bevel(pad, 0.03, 2)
    weighted_normals(pad)
    # driver binnacle hood over the instrument cluster
    binnacle = box("Cluster Binnacle", (0.36, -0.62, 1.225), (0.52, 0.34, 0.06),
                   mats["interior"], root)
    bevel(binnacle, 0.035, 2)
    weighted_normals(binnacle)
    # instrument screen: tilted toward the driver, emissive so it reads at dusk
    screen = box("Cluster Screen", (0.36, -0.685, 1.145), (0.34, 0.014, 0.13),
                 mats["cluster"], root, local=True)
    screen.rotation_euler[0] = math.radians(20)
    for bx in (0.255, 0.465):
        ring = torus(f"Cluster Ring {bx}", (bx, -0.695, 1.145), 0.05, 0.008,
                     mats["cluster"], root, axis="Y", major_seg=20, minor_seg=6)
    # centre stack with its own screen, tilted toward the driver
    stack = box("Centre Stack", (0.0, -0.66, 1.05), (0.30, 0.16, 0.26), mats["interior"], root)
    bevel(stack, 0.02, 1)
    infotaintment = box("Centre Screen", (0.0, -0.725, 1.105), (0.24, 0.014, 0.12),
                        mats["cluster"], root, local=True)
    infotaintment.rotation_euler[0] = math.radians(20)
    infotaintment.rotation_euler[0] = math.radians(30)
    # centre console: shifter + handbrake stubs
    console = box("Centre Console", (0.0, -0.30, 0.88), (0.30, 0.50, 0.34),
                  mats["interior"], root)
    bevel(console, 0.03, 2)
    knob = cyl("Gear Lever", (0.0, -0.34, 1.10), 0.035, 0.16, mats["dark"], root,
               axis="Z", verts=14)
    brake_lever = box("Handbrake", (0.115, -0.16, 1.06), (0.045, 0.18, 0.05),
                      mats["dark"], root)
    # A-pillars + front trim panels + rear trim panels (interior side of the skin)
    for side in (-1, 1):
        pillar = box(f"A Pillar Trim {side}", (side * 0.86, -0.64, 1.58),
                     (0.07, 0.10, 0.62), mats["interior"], root, local=True)
        pillar.rotation_euler[0] = math.radians(-14)
        bevel(pillar, 0.02, 1)
        belt = box(f"Door Belt {side}", (side * 0.90, -0.13, 1.06),
                   (0.07, 1.00, 0.13), mats["interior"], root)
        bevel(belt, 0.02, 1)
        panel = box(f"Door Panel {side}", (side * 0.905, -0.13, 0.88),
                    (0.05, 0.94, 0.30), mats["interior"], root)
        bevel(panel, 0.02, 1)
        # interior door pull, catches the fill light
        pull = box(f"Door Pull {side}", (side * 0.878, -0.13, 1.03),
                   (0.030, 0.26, 0.045), mats["dark"], root)
        rear_panel = box(f"Rear Trim {side}", (side * 0.90, 0.84, 1.12),
                         (0.05, 0.80, 0.60), mats["interior"], root)
        bevel(rear_panel, 0.02, 1)
    # rear-view mirror on a stalk off the roof header
    stalk = box("Mirror Stalk", (0.10, -0.66, 1.72), (0.030, 0.030, 0.16),
                mats["dark"], root)
    mirror = box("Rear View Mirror", (0.10, -0.655, 1.62), (0.26, 0.035, 0.085),
                 mats["dark"], root, local=True)
    mirror.rotation_euler[0] = math.radians(-8)
    glazing = box("Mirror Glass", (0.10, -0.680, 1.62), (0.225, 0.010, 0.062),
                  mats["chrome"], root, local=True)
    glazing.rotation_euler[0] = math.radians(-8)
    # front seats: behind the driver eye (y > 0) so they frame the cockpit,
    # headrests reach into the side view like a real cabin
    for side in (-1, 1):
        cx = side * 0.38
        cushion = box(f"Seat Cushion {side}", (cx, 0.02, 0.955), (0.44, 0.48, 0.11),
                      mats["interior"], root)
        bevel(cushion, 0.04, 2)
        weighted_normals(cushion)
        back = box(f"Seat Back {side}", (cx, 0.255, 1.26), (0.44, 0.11, 0.56),
                   mats["interior"], root, local=True)
        back.rotation_euler[0] = math.radians(6)
        bevel(back, 0.045, 2)
        weighted_normals(back)
        head = box(f"Seat Head {side}", (cx, 0.295, 1.62), (0.28, 0.09, 0.16),
                   mats["interior"], root)
        bevel(head, 0.035, 2)
        weighted_normals(head)
        frame = box(f"Seat Frame {side}", (cx, 0.06, 0.80), (0.30, 0.42, 0.16),
                    mats["dark"], root)
        # inner bolster so the seat is not a flat slab from the side
        bolster = box(f"Seat Bolster {side}", (cx - side * 0.185, -0.02, 1.01),
                      (0.07, 0.36, 0.09), mats["interior"], root)
        bevel(bolster, 0.03, 1)
    # rear bench, visible through the side glass
    back = box("Bench Back", (0, 0.98, 1.15), (1.60, 0.12, 0.52), mats["interior"], root)
    bevel(back, 0.045, 2)
    cushion = box("Bench Cushion", (0, 0.72, 0.955), (1.60, 0.40, 0.13),
                  mats["interior"], root)
    bevel(cushion, 0.04, 2)


def build_steering(mats, root):
    """Named pivot node Steering_Wheel: identity position, rotation baked into
    vertices, so the runtime can set rotation.y as the steer angle directly."""
    pivot = bpy.data.objects.new("Steering_Wheel", None)
    link_to_collection(pivot)
    pivot.parent = root
    hub = cyl("Wheel Hub", (0.34, -0.555, 1.075), 0.048, 0.045, mats["dark"], pivot,
              axis="Y", verts=20)
    rim = torus("Wheel Rim", (0.34, -0.555, 1.075), 0.165, 0.021, mats["interior"], pivot,
                axis="Y", major_seg=28, minor_seg=8)
    for phi in (0.0, math.radians(150), math.radians(210)):
        spoke = box(f"Wheel Spoke {round(phi, 2)}",
                    (0.34 + 0.0825 * math.cos(phi), -0.555,
                     1.075 + 0.0825 * math.sin(phi)),
                    (0.040, 0.020, 0.165), mats["interior"], pivot, local=True)
        spoke.rotation_euler[1] = math.pi / 2 - phi
    horn = box("Wheel Horn Pad", (0.34, -0.570, 1.075), (0.10, 0.012, 0.075),
               mats["dark"], pivot)
    column = cyl("Steering Column", (0.34, -0.44, 1.07), 0.030, 0.20, mats["dark"],
                 pivot, axis="Y", verts=14)


def build_door_handles(mats, root):
    """Exterior pull handles, both sides, front and rear doors."""
    for side in (-1, 1):
        for y in (-0.18, 0.62):
            plate = box(f"Handle Plate {side} {y}", (side * 0.965, y, 1.17),
                        (0.025, 0.24, 0.085), mats["dark"], root)
            bevel(plate, 0.012, 1)
            grip = box(f"Handle Grip {side} {y}", (side * 0.985, y, 1.17),
                       (0.030, 0.185, 0.042), mats["alloy"], root)
            bevel(grip, 0.012, 1)


def decal(name, location, facing, image_path, parent, height):
    """Flat wordmark quad hugging a body side.
    facing: +1 -> outward normal +X (right side), -1 -> outward normal -X.
    Text up = +Z, reading direction = -facing * Y so it reads correctly
    when viewed from outside the vehicle."""
    image = bpy.data.images.load(image_path, check_existing=True)
    # The brand PNG is delivered on a dark matte. Remove that matte and
    # unblend antialiased edge pixels so only the ivory/red ink remains on
    # the olive body after glTF export.
    pixels = list(image.pixels[:])
    matte = (10 / 255, 12 / 255, 15 / 255)
    ink_delta = 0.88
    for index in range(0, len(pixels), 4):
        rgb = pixels[index:index + 3]
        coverage = min(1.0, max(abs(rgb[channel] - matte[channel])
                                for channel in range(3)) / ink_delta)
        if coverage < 0.015:
            pixels[index:index + 4] = (0.0, 0.0, 0.0, 0.0)
        else:
            rgb = [max(0.0, min(1.0, (rgb[channel] - matte[channel] * (1 - coverage)) / coverage))
                   for channel in range(3)]
            pixels[index:index + 4] = (*rgb, coverage)
    image.pixels[:] = pixels
    image.pack()
    mat = bpy.data.materials.new(name + "_Ink")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()
    output = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    _input(bsdf, "Roughness", 0.55)
    _input(bsdf, "Metallic", 0.4)
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = image
    links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
    links.new(bsdf.outputs["BSDF"], output.inputs["Surface"])
    mat.blend_method = "BLEND"
    ratio = image.size[1] / image.size[0] if image.size[0] else 0.2
    width = height / ratio
    y_sign = facing
    half_w, half_h = width / 2, height / 2
    verts = []
    for v in (-half_h, half_h):          # bottom row then top row
        for u in (-half_w, half_w):      # u = reading direction
            verts.append((0, y_sign * u, v))
    faces = [(0, 2, 3, 1)]
    if facing > 0:
        faces = [(0, 1, 3, 2)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    uv_layer = mesh.uv_layers.new(name="UVMap")
    # Vertex order is bottom-left, bottom-right, top-left, top-right.
    # Matching UVs prevent the quad from folding the long wordmark into
    # diagonal stripes when its face winding flips for the opposite side.
    uv_coords = [(0, 0), (1, 0), (0, 1), (1, 1)]
    for loop in mesh.loops:
        uv_layer.data[loop.index].uv = uv_coords[loop.vertex_index]
    obj = mesh_object(name, mat, parent, mesh)
    obj.location = location
    return obj


# --------------------------------------------------------------------------
# merge + export
# --------------------------------------------------------------------------

def merge_children(parent):
    """Deterministic merge via depsgraph evaluation (no bpy.ops join).

    GLTFLoader (three r187) materialises a node as THREE.Group ONLY when the
    node's own glTF mesh resolves to >1 objects: an Empty with child nodes
    stays a plain Object3D and models.ts would silently drop it. So wheel
    pivots are merged into a SINGLE Blender mesh with one material slot per
    material -> the exporter writes them as multi-primitive meshes under one
    node -> loader builds a THREE.Group whose children get spun."""
    bpy.context.view_layer.update()
    parent_inverse = parent.matrix_world.inverted()
    for child in parent.children:
        if child.type == "MESH":
            for mod in [m for m in child.modifiers if m.type == "WEIGHTED_NORMAL"]:
                child.modifiers.remove(mod)
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()

    def eval_mesh(child):
        have_uv = bool(child.data.uv_layers)
        obj_eval = child.evaluated_get(dg)
        return bpy.data.meshes.new_from_object(obj_eval, preserve_all_data_layers=have_uv,
                                               depsgraph=dg), have_uv

    if parent.name.startswith(("Wheel_", "Steering_")):
        children = [c for c in parent.children if c.type == "MESH" and c.data.materials]
        if children:
            verts, faces, smooth, mat_of_face, mat_order = [], [], [], [], []
            for child in children:
                me, _ = eval_mesh(child)
                transform = parent.matrix_world.inverted() @ child.matrix_world
                base = len(verts)
                verts.extend(transform @ v.co for v in me.vertices)
                slots = child.data.materials
                for poly in me.polygons:
                    mat = slots[poly.material_index] if poly.material_index < len(slots) else None
                    if mat is None:
                        mat = slots[0]
                    key = mat.name
                    if key not in mat_order:
                        mat_order.append(key)
                    mat_of_face.append(mat_order.index(key))
                    faces.append(tuple(base + i for i in poly.vertices))
                    smooth.append(poly.use_smooth)
                bpy.data.meshes.remove(me)
                bpy.data.objects.remove(child, do_unlink=True)
            mesh = bpy.data.meshes.new(parent.name + "_Body")
            mesh.from_pydata([tuple(v) for v in verts], [], faces)
            mesh.validate()
            for poly, is_smooth in zip(mesh.polygons, smooth):
                poly.use_smooth = is_smooth
            for name in mat_order:
                mesh.materials.append(bpy.data.materials[name])
            for poly, idx in zip(mesh.polygons, mat_of_face):
                poly.material_index = idx
            mesh.update()
            # NO intermediate Empty: the Wheel_* node itself must carry the
            # multi-primitive mesh, else GLTFLoader makes it a plain
            # Object3D and models.ts drops the pivot (not instanceof Group).
            wheel_name = parent.name
            wheel_loc = tuple(parent.location)
            wheel_parent = parent.parent
            bpy.data.objects.remove(parent, do_unlink=True)
            wheel_node = bpy.data.objects.new(wheel_name, mesh)
            link_to_collection(wheel_node)
            wheel_node.parent = wheel_parent
            wheel_node.location = wheel_loc
        assert wheel_node.type == "MESH" and wheel_node.data is not None \
            and len(wheel_node.data.materials) >= 2 \
            and not wheel_node.children, (
            f"{wheel_name} must export as ONE node with a multi-material "
            "multi-primitive mesh (GLTFLoader THREE.Group contract)")
        return

    groups = {}
    for child in list(parent.children):
        if child.type != "MESH" or not child.data.materials:
            continue
        slots = list(child.data.materials)
        if len(slots) > 1:
            used = {poly.material_index for poly in child.data.polygons}
            if used - {0}:
                # genuinely multi-material: keep it as its own node
                continue
            # primitives from bpy.ops inherit a stale extra slot; collapse
            # to the single material the geometry actually uses.
            key = slots[0].name
            child.data.materials.clear()
            child.data.materials.append(bpy.data.materials[key])
        # use the FIRST material slot as merge key
        groups.setdefault(child.data.materials[0].name, []).append(child)
    for mat_name, children in groups.items():
        if len(children) < 2:
            continue
        verts, faces, smooth = [], [], []
        uv_rows = []
        have_uv = all(child.data.uv_layers for child in children)
        for child in children:
            obj_eval = child.evaluated_get(dg)
            me = bpy.data.meshes.new_from_object(obj_eval, preserve_all_data_layers=have_uv,
                                                 depsgraph=dg)
            transform = parent_inverse @ child.matrix_world
            base = len(verts)
            verts.extend(transform @ v.co for v in me.vertices)
            for poly in me.polygons:
                faces.append(tuple(base + i for i in poly.vertices))
                smooth.append(poly.use_smooth)
            if have_uv:
                layer = me.uv_layers.active.data
                uv_rows.extend(loop.uv[:] for loop in layer)
            bpy.data.meshes.remove(me)
            bpy.data.objects.remove(child, do_unlink=True)
        mesh = bpy.data.meshes.new(f"{parent.name}_{mat_name}")
        mesh.from_pydata([tuple(v) for v in verts], [], faces)
        mesh.validate()
        for poly, is_smooth in zip(mesh.polygons, smooth):
            poly.use_smooth = is_smooth
        if have_uv:
            layer = mesh.uv_layers.new(name="UVMap")
            for loop in mesh.loops:
                layer.data[loop.index].uv = uv_rows[loop.index]
        mesh.update()
        merged = bpy.data.objects.new(f"{parent.name}_{mat_name.replace(' ', '_')}", mesh)
        merged.data.materials.append(bpy.data.materials[mat_name])
        link_to_collection(merged)
        merged.parent = parent


def triangle_count(root):
    total = 0
    for obj in root.children_recursive:
        if obj.type == "MESH":
            for poly in obj.data.polygons:
                total += max(0, len(poly.vertices) - 2)
    return total


def count_by_group(root):
    stats = {}
    for obj in root.children_recursive:
        if obj.type != "MESH":
            continue
        tris = sum(max(0, len(poly.vertices) - 2) for poly in obj.data.polygons)
        key = obj.name.split("_")[0]
        if obj.name.startswith(("Wheel_", "Spare_")):
            key = "Wheels+Spare"
        stats[key] = stats.get(key, 0) + tris
    return stats


# --------------------------------------------------------------------------
# rendering
# --------------------------------------------------------------------------

def render_views(root, out_dir, samples):
    scene = bpy.context.scene
    # ground plane
    bpy.ops.mesh.primitive_plane_add(size=90, location=(0, 0, -0.005))
    ground = bpy.context.object
    ground.name = "Studio floor"
    ground.data.materials.append(material("Studio graphite", (0.030, 0.034, 0.036), 0.0, 0.8))

    world = bpy.data.worlds.get("World") or bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.020, 0.024, 0.028, 1)
        bg.inputs["Strength"].default_value = 1.0

    scene.render.engine = "BLENDER_EEVEE"
    try:
        scene.eevee.taa_render_samples = samples
        scene.eevee.use_raytracing = True
    except AttributeError:
        pass
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"

    for name, location, energy, size, color in [
        ("Key", (-6, -8, 7.5), 2500, 6.0, (1.0, 0.97, 0.92)),
        ("Rim", (6, 6, 5.5), 1800, 4.5, (0.72, 0.80, 1.0)),
        ("Fill", (2.5, -8, 3.0), 1100, 4.0, (0.95, 0.96, 1.0)),
        ("Top", (0, 1, 9), 350, 8.0, (0.9, 0.92, 0.96)),
    ]:
        data = bpy.data.lights.new(name, "AREA")
        data.energy = energy
        data.shape = "DISK"
        data.size = size
        data.color = color
        light = bpy.data.objects.new(name, data)
        link_to_collection(light)
        light.location = location
        light.rotation_euler = (Vector((0, 0, 1.0)) - Vector(location)).to_track_quat("-Z", "Y").to_euler()

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 6.0
    cam = bpy.data.objects.new("Cam", cam_data)
    link_to_collection(cam)
    scene.camera = cam

    os.makedirs(out_dir, exist_ok=True)
    target = Vector((0, 0, 0.95))
    views = {
        "front": Vector((0, -14, 2.6)),
        "side": Vector((14, 0, 1.9)),
        "three_quarter_front": Vector((-9.5, -9.5, 3.4)),
        "three_quarter_rear": Vector((9.5, 9.5, 3.4)),
    }
    paths = {}
    for tag, position in views.items():
        cam.location = position
        cam.rotation_euler = (target - position).to_track_quat("-Z", "Y").to_euler()
        path = os.path.join(out_dir, f"{tag}.png")
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        paths[tag] = path
    return paths


# --------------------------------------------------------------------------
# main
# --------------------------------------------------------------------------

def build(args):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for block_list in (bpy.data.meshes, bpy.data.materials, bpy.data.images,
                       bpy.data.lights, bpy.data.cameras):
        for block in list(block_list):
            if block.users == 0:
                block_list.remove(block)

    mats = make_materials()
    root = bpy.data.objects.new("EPHEMORA_OFFROADER", None)
    link_to_collection(root)

    build_body(mats, root)
    build_glazing(mats, root)
    build_arches(mats, root)
    build_front(mats, root)
    build_rear(mats, root)
    build_roof(mats, root)
    build_details(mats, root)
    build_door_handles(mats, root)
    build_interior(mats, root)
    build_steering(mats, root)
    wheel_names = build_wheels(mats, root)
    build_spare(mats, root)

    # A 120 mm suspension lift applies to bodywork only. Runtime wheel pivots
    # and their axis contract remain at the established physics coordinates.
    wheel_nodes = ("Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR", "Spare_Wheel", "Steering_Wheel")
    for obj in root.children_recursive:
        parent = obj.parent
        under_pivot = False
        while parent is not None and parent is not root:
            if parent.name.startswith(wheel_nodes):
                under_pivot = True
                break
            parent = parent.parent
        if not under_pivot and obj.type == "MESH":
            obj.location.z += 0.12

    # Exposed coil springs above each wheel make the lifted setup legible.
    for side in (-1, 1):
        for axle, y in (("Front", -AXLE_Y), ("Rear", AXLE_Y)):
            for turn in range(5):
                torus(f"{axle} Coil {side} {turn}",
                      (side * 0.91, y, 0.51 + turn * 0.085), 0.12, 0.018,
                      mats["steel"], root, axis="Z", major_seg=20, minor_seg=6)

    project_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    wordmark = os.path.join(project_root, "public/brand/png/ephemora-wordmark-on-dark@2x.png")
    if not os.path.exists(wordmark):
        wordmark = os.path.join(project_root, "public/brand/png/ephemora-mark-filled-on-dark@2x.png")
    if os.path.exists(wordmark):
        decal("EPHEMORA Wordmark L", (-0.962, 0.66, 1.16), -1, wordmark, root, 0.135)
        decal("EPHEMORA Wordmark R", (0.962, 0.66, 1.16), 1, wordmark, root, 0.135)

    for child in root.children:
        if child.type == "EMPTY" and child.name.startswith(("Wheel_", "Spare_", "Steering_")):
            merge_children(child)
    merge_children(root)

    # sanity: wheel nodes are single multi-material mesh nodes so the glTF
    # mesh is multi-primitive and GLTFLoader builds a THREE.Group
    for name in wheel_names:
        node = bpy.data.objects.get(name)
        assert node is not None and node.type == "MESH" and node.data is not None, \
            f"wheel node lost: {name}"
        assert len(node.data.materials) >= 2, f"wheel {name} is not multi-material"
        assert not node.children, f"wheel {name} must have no child nodes"

    # the steering wheel keeps its own node so runtime can steer it; identity
    # position + baked geometry means rotation.y IS the steer angle
    steering = bpy.data.objects.get("Steering_Wheel")
    assert steering is not None and steering.type == "MESH" \
        and steering.data is not None and not steering.children, \
        "Steering_Wheel must export as one multi-material mesh node with no children"
    assert tuple(round(v, 4) for v in steering.location) == (0.0, 0.0, 0.0), \
        "Steering_Wheel node must sit at the origin (rotation = steer angle)"

    tris = triangle_count(root)
    print(f"[v2] triangles: {tris}")

    bpy.ops.object.select_all(action="DESELECT")
    root.select_set(True)
    for child in root.children_recursive:
        child.select_set(True)
    bpy.context.view_layer.objects.active = root

    out_path = os.path.abspath(args.out)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=out_path, export_format="GLB", use_selection=True,
                              export_apply=True, export_yup=True,
                              export_extras=True, export_materials="EXPORT")

    blend_path = os.path.abspath(args.blend)
    os.makedirs(os.path.dirname(blend_path), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    corners = [obj.matrix_world @ Vector(corner) for obj in root.children_recursive
               if obj.type == "MESH" for corner in obj.bound_box]
    minimum = [min(p[i] for p in corners) for i in range(3)]
    maximum = [max(p[i] for p in corners) for i in range(3)]

    report = {
        "model": "EPHEMORA_OFFROADER v2",
        "source": "scripts/blender/build_offroader_v2.py",
        "glb": out_path,
        "bytes": os.path.getsize(out_path),
        "dimensions_m": {
            "x_width": round(maximum[0] - minimum[0], 3),
            "y_length": round(maximum[1] - minimum[1], 3),
            "z_height": round(maximum[2] - minimum[2], 3),
        },
        "min": [round(v, 3) for v in minimum],
        "max": [round(v, 3) for v in maximum],
        "triangles": tris,
        "triangles_by_group": count_by_group(root),
        "wheel_pivots": wheel_names + ["Spare_Wheel", "Steering_Wheel"],
        "materials": sorted({m.name for obj in root.children_recursive if obj.type == "MESH"
                             for m in obj.data.materials}),
    }
    report_path = os.path.abspath(args.report)
    os.makedirs(os.path.dirname(report_path), exist_ok=True)
    with open(report_path, "w", encoding="utf-8") as handle:
        json.dump(report, handle, indent=2)
    print(json.dumps(report, indent=2))

    if not args.no_renders:
        paths = render_views(root, os.path.abspath(args.renders), args.samples)
        report["renders"] = paths
        with open(report_path, "w", encoding="utf-8") as handle:
            json.dump(report, handle, indent=2)


build(parse_args())
