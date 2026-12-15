"""Generate Q-BOT, the friendly exploration robot, as public/assets/models/qbot.glb."""
import bpy
import math
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "assets", "models")
os.makedirs(OUT, exist_ok=True)


def linear(hex_str):
    h = hex_str.lstrip("#")
    vals = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in vals) + (1.0,)


def mat(name, color, rough=0.6, metallic=0.25, emissive=None, strength=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = linear(color)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metallic
    if emissive:
        b.inputs["Emission Color"].default_value = linear(emissive)
        b.inputs["Emission Strength"].default_value = strength
    return m


def clear():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)


def finish(o, material, name):
    o.name = name
    o.data.materials.append(material)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def sphere(name, loc, radius, material, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=12, radius=radius, location=loc)
    o = bpy.context.object
    o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(o, material, name)


def box(name, loc, size, material, bevel=0.04):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.object
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        mod = o.modifiers.new("Soft", "BEVEL")
        mod.width = bevel
        mod.segments = 3
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return finish(o, material, name)


def cylinder(name, loc, r1, r2, depth, material, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=r1, radius2=r2, depth=depth, location=loc)
    o = bpy.context.object
    o.rotation_euler = rot
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return finish(o, material, name)


clear()
shell = mat("Shell", "#e8eef2", 0.45, 0.25)
dark = mat("DarkMetal", "#39434c", 0.5, 0.55)
accent = mat("Accent", "#167d9c", 0.4, 0.3)
glow = mat("EyeGlow", "#9df6ff", 0.25, 0.1, emissive="#57e8ff", strength=3.0)
core = mat("Core", "#ffd166", 0.3, 0.2, emissive="#ffb43a", strength=2.0)

# body and chest core
sphere("Body", (0, 0, 1.15), 1, shell, (0.42, 0.32, 0.52))
box("ChestPlate", (0, -0.3, 1.2), (0.5, 0.08, 0.5), dark)
sphere("CoreLight", (0, -0.36, 1.2), 0.11, core, (1, 0.6, 1))
box("Backpack", (0, 0.3, 1.2), (0.4, 0.22, 0.48), dark)

# head, face plate, expressive glowing eyes
sphere("Head", (0, -0.02, 1.88), 0.36, shell, (1, 0.92, 0.95))
box("FacePlate", (0, -0.31, 1.88), (0.48, 0.06, 0.34), dark)
for sx in (-1, 1):
    sphere("Eye_" + ("L" if sx < 0 else "R"), (sx * 0.14, -0.36, 1.9), 0.075, glow, (1, 0.55, 1))
    cylinder("Ear_" + ("L" if sx < 0 else "R"), (sx * 0.36, 0, 1.88), 0.07, 0.07, 0.1, accent, rot=(0, math.pi / 2, 0))
cylinder("Antenna", (0, 0, 2.24), 0.025, 0.02, 0.32, dark)
sphere("AntennaTip", (0, 0, 2.42), 0.06, glow)

# arms as separate named groups for animation
for side, label in ((-1, "L"), (1, "R")):
    shoulder = bpy.data.objects.new("Arm" + label, None)
    bpy.context.collection.objects.link(shoulder)
    shoulder.location = (side * 0.46, 0, 1.42)
    upper = cylinder("ArmUpper_" + label, (0, 0, -0.22), 0.085, 0.075, 0.42, shell)
    upper.parent = shoulder
    joint = sphere("ArmJoint_" + label, (0, 0, -0.45), 0.09, accent)
    joint.parent = shoulder
    lower = cylinder("ArmLower_" + label, (0, -0.03, -0.68), 0.07, 0.065, 0.4, dark)
    lower.parent = shoulder
    hand = sphere("Hand_" + label, (0, -0.05, -0.9), 0.1, accent)
    hand.parent = shoulder

# legs as separate named groups
for side, label in ((-1, "L"), (1, "R")):
    hip = bpy.data.objects.new("Leg" + label, None)
    bpy.context.collection.objects.link(hip)
    hip.location = (side * 0.2, 0, 0.78)
    thigh = cylinder("Thigh_" + label, (0, 0, -0.22), 0.1, 0.09, 0.42, shell)
    thigh.parent = hip
    knee = sphere("Knee_" + label, (0, 0, -0.44), 0.11, accent)
    knee.parent = hip
    shin = cylinder("Shin_" + label, (0, 0, -0.66), 0.085, 0.075, 0.4, dark)
    shin.parent = hip
    foot = box("Foot_" + label, (0, -0.1, -0.88), (0.2, 0.34, 0.14), shell)
    foot.parent = hip

path = os.path.join(OUT, "qbot.glb")
bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_yup=True, export_cameras=False, export_lights=False)
print("WROTE", path, os.path.getsize(path), "bytes")
