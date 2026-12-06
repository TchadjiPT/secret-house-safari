import os
import math
import bpy
import bmesh
from mathutils import Vector

OUT_DIR = "/workspace/assets/models"
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, roughness=0.55, metallic=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if emission is not None and "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def set_smooth(obj):
    if obj.type != "MESH":
        return
    for p in obj.data.polygons:
        p.use_smooth = True


def add_uv_box(obj):
    if obj.type != "MESH":
        return
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=66.0, island_margin=0.02)
    bpy.ops.object.mode_set(mode="OBJECT")


def add_bevel(obj, width=0.02, segments=2):
    mod = obj.modifiers.new(name="Bevel", type="BEVEL")
    mod.width = width
    mod.segments = segments
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def new_empty(name, loc=(0, 0, 0), parent=None):
    empty = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(empty)
    empty.location = loc
    if parent:
        empty.parent = parent
    return empty


def add_box(name, size, loc=(0, 0, 0), mat=None, parent=None, bevel=0.015, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        add_bevel(obj, bevel, 2)
    if mat:
        obj.data.materials.append(mat)
    set_smooth(obj)
    add_uv_box(obj)
    if parent:
        obj.parent = parent
    return obj


def add_cyl(name, radius, depth, loc=(0, 0, 0), mat=None, parent=None, segs=18, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=segs, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    if mat:
        obj.data.materials.append(mat)
    set_smooth(obj)
    add_uv_box(obj)
    if parent:
        obj.parent = parent
    return obj


def add_sphere(name, radius, loc=(0, 0, 0), mat=None, parent=None, scale=(1, 1, 1), segs=18, rings=12):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=radius, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if mat:
        obj.data.materials.append(mat)
    set_smooth(obj)
    add_uv_box(obj)
    if parent:
        obj.parent = parent
    return obj


def add_cone(name, r1, r2, depth, loc=(0, 0, 0), mat=None, parent=None, segs=18, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=segs, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    if mat:
        obj.data.materials.append(mat)
    set_smooth(obj)
    add_uv_box(obj)
    if parent:
        obj.parent = parent
    return obj


def export_glb(filename):
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_lights=False,
        export_cameras=False,
        export_apply=True,
    )
    print("Exported", path)


# ============================================================
# ARTICULATED STYLIZED CHARACTERS
# Note: Blender Z-up exports to glTF Y-up automatically!
# So in Blender: X = left/right, Y = front/back (use -Y as forward so +Z in glTF faces forward), Z = up.
# ============================================================
def build_character(cfg):
    clear_scene()
    s = cfg["scale"]
    root = new_empty("character_root")

    m_skin = make_mat("skin", cfg["skin"], 0.65)
    m_shirt = make_mat("shirt", cfg["shirt"], 0.65)
    m_pants = make_mat("pants", cfg["pants"], 0.72)
    m_shoes = make_mat("shoes", cfg["shoes"], 0.48)
    m_hair = make_mat("hair", cfg["hair"], 0.6)
    m_eye = make_mat("eye", (0.06, 0.06, 0.09), 0.15)
    m_white = make_mat("eye_white", (0.97, 0.97, 0.98), 0.25)
    m_accent = make_mat("accent", cfg["accent"], 0.5)

    leg_h = 0.46 * s
    torso_h = 0.48 * s
    hip_z = leg_h
    shoulder_z = leg_h + torso_h * 0.85
    neck_z = leg_h + torso_h

    # Torso pivot
    torso = new_empty("torso_pivot", (0, 0, hip_z), root)
    add_box("torso_mesh", (0.36 * s * cfg["w"], 0.24 * s * cfg["w"], torso_h), (0, 0, torso_h * 0.5), m_shirt, torso, bevel=0.05 * s)
    # Belt/stripe
    add_box("belt", (0.37 * s * cfg["w"], 0.25 * s * cfg["w"], 0.06 * s), (0, 0, 0.06 * s), m_accent, torso, bevel=0.015 * s)

    # Backpack / Apron / Shawl / Headphones depending on role
    if cfg.get("backpack"):
        add_box("backpack", (0.26 * s, 0.15 * s, 0.30 * s), (0, 0.17 * s, torso_h * 0.52), m_accent, torso, bevel=0.04 * s)
    if cfg.get("apron"):
        add_box("apron", (0.32 * s * cfg["w"], 0.04 * s, 0.36 * s), (0, -0.13 * s * cfg["w"], torso_h * 0.36), m_accent, torso, bevel=0.01 * s)
    if cfg.get("shawl"):
        add_box("shawl", (0.42 * s * cfg["w"], 0.28 * s * cfg["w"], 0.22 * s), (0, 0.01 * s, torso_h * 0.78), m_accent, torso, bevel=0.05 * s)
    if cfg.get("headphones"):
        add_cyl("hp_band", 0.14 * s, 0.04 * s, (0, 0, torso_h * 0.96), m_accent, torso, rot=(0, math.pi / 2, 0))

    # Head pivot
    head = new_empty("head_pivot", (0, 0, torso_h), torso)
    head_r = 0.21 * s
    add_sphere("head_mesh", head_r, (0, 0, head_r * 0.95), m_skin, head, scale=(1.0, 0.96, 1.04))
    # Eyes facing -Y
    for side in (-1, 1):
        add_sphere(f"eye_w_{side}", 0.036 * s, (side * 0.072 * s, -head_r * 0.88, head_r * 0.98), m_white, head)
        add_sphere(f"eye_p_{side}", 0.022 * s, (side * 0.072 * s, -head_r * 0.94, head_r * 0.98), m_eye, head)
    # Cute nose
    add_sphere("nose", 0.032 * s, (0, -head_r * 0.98, head_r * 0.85), m_skin, head)

    # Hair / Hat / Glasses / Mustache
    hair_style = cfg["hair_style"]
    if hair_style == "cap":
        add_sphere("hair_back", head_r * 1.03, (0, 0.02 * s, head_r * 1.05), m_hair, head, scale=(1, 1, 0.85))
        add_sphere("cap_dome", head_r * 1.08, (0, 0.01 * s, head_r * 1.25), m_accent, head, scale=(1.02, 1.05, 0.65))
        add_box("cap_brim", (0.24 * s, 0.16 * s, 0.03 * s), (0, -head_r * 0.95, head_r * 1.18), m_accent, head, bevel=0.01 * s)
    elif hair_style == "pigtails":
        add_sphere("hair_top", head_r * 1.05, (0, 0.02 * s, head_r * 1.15), m_hair, head, scale=(1.04, 1.04, 0.85))
        for side in (-1, 1):
            add_sphere(f"bun_{side}", 0.095 * s, (side * head_r * 1.0, 0.04 * s, head_r * 1.35), m_hair, head)
            add_sphere(f"clip_{side}", 0.035 * s, (side * head_r * 0.82, -0.05 * s, head_r * 1.32), m_accent, head)
    elif hair_style == "dad":
        add_sphere("hair_top", head_r * 1.04, (0, 0.03 * s, head_r * 1.16), m_hair, head, scale=(1.02, 1.02, 0.78))
        # Mustache & glasses
        add_box("mustache", (0.14 * s, 0.04 * s, 0.035 * s), (0, -head_r * 0.96, head_r * 0.72), m_hair, head, bevel=0.01 * s)
        m_glass = make_mat("glasses", (0.15, 0.16, 0.2), 0.2, 0.4)
        for side in (-1, 1):
            add_box(f"glass_{side}", (0.08 * s, 0.02 * s, 0.055 * s), (side * 0.072 * s, -head_r * 0.95, head_r * 0.98), m_glass, head, bevel=0.005 * s)
    elif hair_style == "bun":
        add_sphere("hair_top", head_r * 1.05, (0, 0.02 * s, head_r * 1.14), m_hair, head, scale=(1.03, 1.03, 0.82))
        add_sphere("hair_bun", 0.095 * s, (0, head_r * 0.92, head_r * 1.25), m_hair, head)
    elif hair_style == "grandma":
        add_sphere("hair_top", head_r * 1.06, (0, 0.02 * s, head_r * 1.14), m_hair, head, scale=(1.04, 1.04, 0.82))
        add_sphere("hair_bun", 0.11 * s, (0, head_r * 0.85, head_r * 1.38), m_hair, head)
        m_glass = make_mat("glasses_gold", (0.75, 0.62, 0.25), 0.2, 0.7)
        for side in (-1, 1):
            add_cyl(f"round_glass_{side}", 0.042 * s, 0.015 * s, (side * 0.072 * s, -head_r * 0.96, head_r * 0.98), m_glass, head, rot=(math.pi / 2, 0, 0))
    elif hair_style == "backcap":
        add_sphere("hair_top", head_r * 1.03, (0, 0.0, head_r * 1.08), m_hair, head, scale=(1.02, 1.02, 0.82))
        add_sphere("cap_dome", head_r * 1.08, (0, 0.02 * s, head_r * 1.24), m_accent, head, scale=(1.02, 1.05, 0.65))
        add_box("cap_brim_back", (0.22 * s, 0.15 * s, 0.03 * s), (0, head_r * 0.95, head_r * 1.15), m_accent, head, bevel=0.01 * s)

    # Arms (pivoted at shoulder)
    for idx, side in enumerate((-1, 1)):
        name = "left_arm_pivot" if side < 0 else "right_arm_pivot"
        arm_p = new_empty(name, (side * 0.24 * s * cfg["w"], 0, torso_h * 0.85), torso)
        add_cyl(f"arm_{idx}", 0.062 * s, 0.34 * s, (0, 0, -0.15 * s), m_shirt, arm_p)
        add_sphere(f"hand_{idx}", 0.062 * s, (0, 0, -0.34 * s), m_skin, arm_p)
        if cfg.get("teacup") and side > 0:
            m_cup = make_mat("cup", (0.95, 0.93, 0.88), 0.25)
            add_cyl("teacup", 0.045 * s, 0.06 * s, (0, -0.09 * s, -0.34 * s), m_cup, arm_p)

    # Legs (pivoted at hip)
    for idx, side in enumerate((-1, 1)):
        name = "left_leg_pivot" if side < 0 else "right_leg_pivot"
        leg_p = new_empty(name, (side * 0.105 * s * cfg["w"], 0, hip_z), root)
        add_cyl(f"leg_{idx}", 0.075 * s, leg_h * 0.82, (0, 0, -leg_h * 0.41), m_pants, leg_p)
        add_box(f"shoe_{idx}", (0.14 * s, 0.21 * s, 0.10 * s), (0, -0.035 * s, -leg_h + 0.05 * s), m_shoes, leg_p, bevel=0.025 * s)

    export_glb(cfg["file"])


CHARACTERS = [
    {
        "file": "kid_boy.glb",
        "scale": 0.85,
        "w": 1.0,
        "skin": (0.95, 0.76, 0.62),
        "shirt": (0.15, 0.62, 0.85),
        "pants": (0.20, 0.30, 0.48),
        "shoes": (0.88, 0.24, 0.22),
        "hair": (0.32, 0.18, 0.10),
        "accent": (0.96, 0.72, 0.18),
        "hair_style": "cap",
        "backpack": True,
    },
    {
        "file": "kid_girl.glb",
        "scale": 0.84,
        "w": 0.96,
        "skin": (0.93, 0.73, 0.58),
        "shirt": (0.94, 0.42, 0.32),
        "pants": (0.22, 0.26, 0.44),
        "shoes": (0.96, 0.76, 0.18),
        "hair": (0.24, 0.12, 0.07),
        "accent": (0.24, 0.80, 0.68),
        "hair_style": "pigtails",
        "backpack": True,
    },
    {
        "file": "dad.glb",
        "scale": 1.24,
        "w": 1.15,
        "skin": (0.92, 0.73, 0.59),
        "shirt": (0.58, 0.16, 0.22),
        "pants": (0.20, 0.22, 0.26),
        "shoes": (0.34, 0.20, 0.12),
        "hair": (0.18, 0.13, 0.10),
        "accent": (0.45, 0.30, 0.16),
        "hair_style": "dad",
    },
    {
        "file": "mom.glb",
        "scale": 1.12,
        "w": 0.98,
        "skin": (0.94, 0.76, 0.63),
        "shirt": (0.18, 0.54, 0.52),
        "pants": (0.26, 0.30, 0.36),
        "shoes": (0.36, 0.22, 0.18),
        "hair": (0.38, 0.20, 0.11),
        "accent": (0.92, 0.82, 0.62),
        "hair_style": "bun",
        "apron": True,
    },
    {
        "file": "grandma.glb",
        "scale": 1.02,
        "w": 1.02,
        "skin": (0.94, 0.78, 0.68),
        "shirt": (0.56, 0.44, 0.68),
        "pants": (0.36, 0.32, 0.44),
        "shoes": (0.28, 0.24, 0.26),
        "hair": (0.85, 0.86, 0.90),
        "accent": (0.88, 0.74, 0.88),
        "hair_style": "grandma",
        "shawl": True,
        "teacup": True,
    },
    {
        "file": "sibling.glb",
        "scale": 1.08,
        "w": 0.96,
        "skin": (0.92, 0.73, 0.58),
        "shirt": (0.42, 0.28, 0.78),
        "pants": (0.18, 0.24, 0.36),
        "shoes": (0.92, 0.92, 0.94),
        "hair": (0.16, 0.11, 0.09),
        "accent": (0.96, 0.36, 0.42),
        "hair_style": "backcap",
        "headphones": True,
    },
]

for c in CHARACTERS:
    build_character(c)


# ============================================================
# HIGH-DETAIL FURNITURE & PROPS
# ============================================================
def build_bed():
    clear_scene()
    m_wood = make_mat("oak", (0.56, 0.36, 0.20), 0.55)
    m_mattress = make_mat("mattress", (0.95, 0.94, 0.90), 0.78)
    m_quilt = make_mat("quilt", (0.24, 0.58, 0.82), 0.72)
    m_pillow = make_mat("pillow", (0.98, 0.82, 0.34), 0.75)

    add_box("frame", (1.35, 2.1, 0.26), (0, 0, 0.22), m_wood, bevel=0.02)
    add_box("headboard", (1.42, 0.12, 0.92), (0, 0.99, 0.46), m_wood, bevel=0.025)
    add_box("footboard", (1.42, 0.10, 0.46), (0, -0.99, 0.23), m_wood, bevel=0.02)
    add_box("mattress", (1.24, 1.88, 0.22), (0, 0.0, 0.42), m_mattress, bevel=0.04)
    add_box("quilt", (1.28, 1.28, 0.24), (0, -0.30, 0.43), m_quilt, bevel=0.05)
    for sx in (-0.30, 0.30):
        add_box(f"pillow_{sx}", (0.48, 0.34, 0.14), (sx, 0.72, 0.58), m_pillow, bevel=0.05)
    export_glb("bed.glb")


def build_desk_set():
    clear_scene()
    m_wood = make_mat("desk_wood", (0.62, 0.42, 0.24), 0.5)
    m_white = make_mat("drawer", (0.92, 0.90, 0.85), 0.55)
    m_lamp = make_mat("lamp", (0.96, 0.72, 0.20), 0.35, 0.2)
    m_glow = make_mat("bulb", (1.0, 0.92, 0.65), 0.2, 0.0, (1.0, 0.9, 0.55), 1.5)
    m_book = make_mat("notebook", (0.28, 0.65, 0.56), 0.6)

    add_box("top", (1.5, 0.75, 0.08), (0, 0, 0.74), m_wood, bevel=0.015)
    add_box("pedestal_r", (0.45, 0.68, 0.70), (0.48, 0, 0.35), m_white, bevel=0.015)
    add_box("leg_l", (0.08, 0.66, 0.70), (-0.66, 0, 0.35), m_wood, bevel=0.015)
    # Lamp
    add_cyl("lamp_base", 0.10, 0.04, (-0.52, 0.18, 0.80), m_lamp)
    add_cyl("lamp_stem", 0.02, 0.32, (-0.52, 0.18, 0.96), m_lamp)
    add_cone("lamp_shade", 0.14, 0.08, 0.18, (-0.52, 0.18, 1.14), m_lamp)
    add_sphere("lamp_bulb", 0.05, (-0.52, 0.18, 1.09), m_glow)
    # Notebook
    add_box("notebook", (0.32, 0.24, 0.03), (0.05, -0.10, 0.795), m_book, bevel=0.005, rot=(0, 0, 0.15))
    # Chair tucked in front
    add_box("chair_seat", (0.48, 0.46, 0.06), (0, -0.58, 0.44), m_wood, bevel=0.02)
    add_box("chair_back", (0.46, 0.06, 0.44), (0, -0.78, 0.68), m_wood, bevel=0.02)
    for lx in (-0.19, 0.19):
        for ly in (-0.38, -0.76):
            add_cyl(f"c_leg_{lx}_{ly}", 0.028, 0.43, (lx, ly, 0.215), m_wood)
    export_glb("desk_set.glb")


def build_sofa():
    clear_scene()
    m_fabric = make_mat("sofa_teal", (0.18, 0.48, 0.52), 0.82)
    m_cushion = make_mat("cushion_gold", (0.92, 0.70, 0.24), 0.78)
    m_wood = make_mat("walnut", (0.34, 0.20, 0.11), 0.45)

    add_box("base", (2.4, 0.96, 0.32), (0, 0, 0.24), m_fabric, bevel=0.05)
    add_box("backrest", (2.4, 0.24, 0.78), (0, 0.36, 0.62), m_fabric, bevel=0.06)
    for sx in (-1.08, 1.08):
        add_box(f"arm_{sx}", (0.24, 0.96, 0.54), (sx, 0, 0.44), m_fabric, bevel=0.05)
        add_box(f"throw_{sx}", (0.34, 0.16, 0.34), (sx * 0.72, 0.14, 0.58), m_cushion, bevel=0.05, rot=(0.25, 0, sx * 0.2))
    for lx in (-1.05, 1.05):
        for ly in (-0.38, 0.38):
            add_cyl(f"leg_{lx}_{ly}", 0.04, 0.14, (lx, ly, 0.07), m_wood)
    export_glb("sofa.glb")


def build_coffee_table():
    clear_scene()
    m_wood = make_mat("oak_table", (0.58, 0.38, 0.20), 0.45)
    m_mug = make_mat("mug", (0.90, 0.32, 0.26), 0.3)
    m_mag = make_mat("mag", (0.94, 0.92, 0.86), 0.65)
    add_box("top", (1.35, 0.75, 0.08), (0, 0, 0.44), m_wood, bevel=0.035)
    add_box("shelf", (1.10, 0.55, 0.04), (0, 0, 0.18), m_wood, bevel=0.015)
    for lx in (-0.54, 0.54):
        for ly in (-0.28, 0.28):
            add_cyl(f"leg_{lx}_{ly}", 0.032, 0.42, (lx, ly, 0.21), m_wood)
    add_cyl("mug", 0.05, 0.10, (-0.32, 0.10, 0.53), m_mug)
    add_box("magazine", (0.28, 0.22, 0.03), (0.24, -0.06, 0.495), m_mag, bevel=0.005, rot=(0, 0, -0.2))
    export_glb("coffee_table.glb")


def build_tv_console():
    clear_scene()
    m_wood = make_mat("walnut", (0.38, 0.23, 0.13), 0.48)
    m_screen = make_mat("tv_screen", (0.10, 0.14, 0.22), 0.18, 0.1, (0.14, 0.24, 0.38), 0.4)
    m_frame = make_mat("tv_frame", (0.08, 0.08, 0.10), 0.3, 0.4)
    add_box("credenza", (1.9, 0.52, 0.46), (0, 0, 0.30), m_wood, bevel=0.025)
    for lx in (-0.82, 0.82):
        for ly in (-0.18, 0.18):
            add_cyl(f"leg_{lx}_{ly}", 0.03, 0.12, (lx, ly, 0.06), m_wood)
    add_box("tv_stand", (0.40, 0.22, 0.06), (0, 0, 0.56), m_frame, bevel=0.01)
    add_box("tv_neck", (0.10, 0.08, 0.16), (0, 0.04, 0.65), m_frame, bevel=0.01)
    add_box("tv_body", (1.45, 0.07, 0.84), (0, 0.02, 1.06), m_frame, bevel=0.015)
    add_box("tv_panel", (1.36, 0.02, 0.76), (0, -0.02, 1.06), m_screen, bevel=0.0)
    export_glb("tv_console.glb")


def build_bookshelf():
    clear_scene()
    m_wood = make_mat("shelf_wood", (0.48, 0.30, 0.16), 0.52)
    colors = [
        (0.85, 0.28, 0.24),
        (0.22, 0.56, 0.78),
        (0.92, 0.72, 0.22),
        (0.28, 0.68, 0.44),
        (0.68, 0.36, 0.72),
    ]
    book_mats = [make_mat(f"book_{i}", c, 0.65) for i, c in enumerate(colors)]

    add_box("back", (1.30, 0.06, 2.0), (0, 0.19, 1.0), m_wood, bevel=0.01)
    for sx in (-0.62, 0.62):
        add_box(f"side_{sx}", (0.07, 0.42, 2.0), (sx, 0, 1.0), m_wood, bevel=0.01)
    for idx, sz in enumerate((0.08, 0.56, 1.04, 1.52, 1.97)):
        add_box(f"plank_{idx}", (1.28, 0.42, 0.06), (0, 0, sz), m_wood, bevel=0.01)
        if idx < 4:
            # Fill books across shelf
            x_cur = -0.50
            for b in range(7):
                bw = 0.08 + ((idx + b) % 3) * 0.02
                bh = 0.28 + ((idx * 2 + b) % 3) * 0.04
                add_box(f"bk_{idx}_{b}", (bw, 0.26, bh), (x_cur, 0.02, sz + 0.03 + bh * 0.5), book_mats[(idx + b) % len(book_mats)], bevel=0.008)
                x_cur += bw + 0.045
    export_glb("bookshelf.glb")


def build_kitchen_counter():
    clear_scene()
    m_cab = make_mat("cabinet_sage", (0.64, 0.76, 0.66), 0.55)
    m_top = make_mat("counter_top", (0.94, 0.91, 0.85), 0.35)
    m_chrome = make_mat("chrome", (0.82, 0.84, 0.86), 0.2, 0.85)
    m_jar = make_mat("jar", (0.92, 0.54, 0.24), 0.28)
    add_box("cabinet", (2.2, 0.76, 0.84), (0, 0, 0.42), m_cab, bevel=0.02)
    add_box("countertop", (2.28, 0.82, 0.07), (0, -0.02, 0.875), m_top, bevel=0.015)
    # Sink & faucet
    add_box("sink_basin", (0.64, 0.46, 0.04), (-0.45, -0.02, 0.91), m_chrome, bevel=0.01)
    add_cyl("faucet_post", 0.025, 0.22, (-0.45, 0.16, 1.02), m_chrome)
    add_box("faucet_spout", (0.04, 0.14, 0.04), (-0.45, 0.10, 1.12), m_chrome, bevel=0.01)
    # Ceramic Cookie Jar on right
    add_cyl("cookie_jar", 0.14, 0.24, (0.65, -0.05, 1.03), m_jar)
    add_sphere("jar_lid", 0.13, (0.65, -0.05, 1.16), m_top, scale=(1, 1, 0.45))
    export_glb("kitchen_counter.glb")


def build_fridge():
    clear_scene()
    m_body = make_mat("fridge_mint", (0.76, 0.90, 0.86), 0.32)
    m_metal = make_mat("handle", (0.84, 0.86, 0.88), 0.2, 0.85)
    m_mag1 = make_mat("mag1", (0.94, 0.34, 0.28), 0.4)
    m_mag2 = make_mat("mag2", (0.96, 0.76, 0.20), 0.4)
    add_box("body", (0.92, 0.84, 1.92), (0, 0, 0.96), m_body, bevel=0.06)
    add_box("seam", (0.94, 0.04, 0.02), (0, -0.41, 1.32), m_metal, bevel=0.005)
    add_cyl("handle_top", 0.022, 0.36, (-0.30, -0.45, 1.56), m_metal)
    add_cyl("handle_bot", 0.022, 0.48, (-0.30, -0.45, 0.92), m_metal)
    add_box("magnet1", (0.08, 0.02, 0.08), (0.12, -0.425, 1.55), m_mag1, bevel=0.005)
    add_sphere("magnet2", 0.045, (0.24, -0.425, 1.44), m_mag2)
    export_glb("fridge.glb")


def build_dining_table():
    clear_scene()
    m_wood = make_mat("oak_warm", (0.60, 0.40, 0.22), 0.48)
    m_bowl = make_mat("bowl", (0.92, 0.86, 0.74), 0.35)
    m_apple = make_mat("apple", (0.88, 0.22, 0.20), 0.35)
    add_cyl("table_top", 0.88, 0.08, (0, 0, 0.74), m_wood, segs=24)
    add_cyl("pedestal", 0.14, 0.70, (0, 0, 0.35), m_wood)
    add_cyl("base", 0.46, 0.06, (0, 0, 0.03), m_wood, segs=20)
    add_cyl("fruit_bowl", 0.18, 0.08, (0, 0, 0.82), m_bowl)
    for ax, ay in ((-0.05, 0.03), (0.06, -0.02), (0.0, 0.06)):
        add_sphere(f"apple_{ax}_{ay}", 0.055, (ax, ay, 0.87), m_apple)
    for i in range(4):
        ang = i * math.pi / 2 + math.pi / 4
        cx, cy = math.cos(ang) * 1.02, math.sin(ang) * 1.02
        add_box(f"ch_seat_{i}", (0.42, 0.42, 0.06), (cx, cy, 0.44), m_wood, bevel=0.02, rot=(0, 0, ang))
        bx, by = math.cos(ang) * 1.20, math.sin(ang) * 1.20
        add_box(f"ch_back_{i}", (0.06, 0.40, 0.42), (bx, by, 0.66), m_wood, bevel=0.02, rot=(0, 0, ang))
        add_cyl(f"ch_leg_{i}", 0.04, 0.42, (cx, cy, 0.21), m_wood)
    export_glb("dining_table.glb")


def build_potted_plant():
    clear_scene()
    m_pot = make_mat("terracotta", (0.78, 0.42, 0.26), 0.65)
    m_soil = make_mat("soil", (0.22, 0.15, 0.10), 0.9)
    m_leaf = make_mat("leaf_green", (0.20, 0.58, 0.28), 0.55)
    add_cone("pot", 0.18, 0.25, 0.42, (0, 0, 0.21), m_pot)
    add_cyl("soil", 0.22, 0.04, (0, 0, 0.40), m_soil)
    for i in range(6):
        ang = i * math.pi / 3
        dx, dy = math.cos(ang) * 0.18, math.sin(ang) * 0.18
        add_sphere(f"leaf_{i}", 0.18, (dx, dy, 0.64 + (i % 2) * 0.12), m_leaf, scale=(1.2, 0.65, 0.35))
    export_glb("potted_plant.glb")


def build_garden_bush():
    clear_scene()
    m_bush1 = make_mat("bush_dark", (0.16, 0.48, 0.22), 0.78)
    m_bush2 = make_mat("bush_bright", (0.24, 0.64, 0.28), 0.75)
    m_flower = make_mat("flower", (0.98, 0.78, 0.28), 0.5)
    clumps = [
        (0, 0, 0.52, 0.68, m_bush1),
        (-0.48, 0.08, 0.44, 0.55, m_bush2),
        (0.48, -0.06, 0.46, 0.56, m_bush2),
        (0.05, 0.36, 0.42, 0.48, m_bush1),
        (-0.12, -0.34, 0.42, 0.48, m_bush2),
    ]
    for idx, (x, y, z, r, m) in enumerate(clumps):
        add_sphere(f"clump_{idx}", r, (x, y, z), m, scale=(1.05, 1.05, 0.88))
    for fx, fy, fz in ((-0.45, -0.32, 0.72), (0.38, 0.25, 0.80), (0.05, -0.45, 0.64)):
        add_sphere(f"fl_{fx}", 0.065, (fx, fy, fz), m_flower)
    export_glb("garden_bush.glb")


def build_garden_shed():
    clear_scene()
    m_wood = make_mat("shed_wood", (0.64, 0.46, 0.28), 0.72)
    m_trim = make_mat("shed_trim", (0.92, 0.90, 0.82), 0.6)
    m_roof = make_mat("shed_roof", (0.68, 0.28, 0.22), 0.7)
    # Open front (-Y) so player can see & step near it
    add_box("floor", (2.6, 2.2, 0.12), (0, 0, 0.06), m_wood, bevel=0.01)
    add_box("wall_back", (2.6, 0.14, 2.1), (0, 1.03, 1.05), m_wood, bevel=0.01)
    add_box("wall_l", (0.14, 2.2, 2.1), (-1.23, 0, 1.05), m_wood, bevel=0.01)
    add_box("wall_r", (0.14, 2.2, 2.1), (1.23, 0, 1.05), m_wood, bevel=0.01)
    add_box("front_header", (2.6, 0.14, 0.42), (0, -1.03, 1.92), m_trim, bevel=0.01)
    # Pitched roof
    add_box("roof_l", (1.65, 2.55, 0.12), (-0.70, 0, 2.38), m_roof, bevel=0.02, rot=(0, -0.42, 0))
    add_box("roof_r", (1.65, 2.55, 0.12), (0.70, 0, 2.38), m_roof, bevel=0.02, rot=(0, 0.42, 0))
    # Crate inside
    add_box("crate", (0.55, 0.55, 0.50), (-0.65, 0.45, 0.37), m_trim, bevel=0.02)
    export_glb("garden_shed.glb")


def build_tree_oak():
    clear_scene()
    m_trunk = make_mat("bark", (0.42, 0.28, 0.18), 0.85)
    m_leaf1 = make_mat("canopy1", (0.18, 0.52, 0.22), 0.75)
    m_leaf2 = make_mat("canopy2", (0.26, 0.64, 0.28), 0.75)
    add_cone("trunk", 0.34, 0.22, 2.4, (0, 0, 1.2), m_trunk)
    add_sphere("can1", 1.35, (0, 0, 2.85), m_leaf1, scale=(1.1, 1.1, 0.85))
    add_sphere("can2", 1.05, (0.75, 0.45, 2.55), m_leaf2, scale=(1.0, 1.0, 0.82))
    add_sphere("can3", 1.00, (-0.70, -0.35, 2.65), m_leaf2, scale=(1.0, 1.0, 0.85))
    add_sphere("can4", 0.90, (0.0, 0.0, 3.65), m_leaf2, scale=(1.0, 1.0, 0.85))
    export_glb("tree_oak.glb")


def build_study_easel():
    clear_scene()
    m_wood = make_mat("easel_wood", (0.52, 0.32, 0.16), 0.55)
    m_gold = make_mat("frame_gold", (0.92, 0.72, 0.22), 0.25, 0.7)
    m_canvas = make_mat("canvas", (0.98, 0.96, 0.88), 0.75)
    m_art1 = make_mat("art_sky", (0.35, 0.72, 0.92), 0.6)
    m_art2 = make_mat("art_sun", (0.98, 0.78, 0.20), 0.4, 0.0, (0.98, 0.78, 0.20), 0.6)

    add_box("leg_l", (0.07, 0.07, 1.75), (-0.34, -0.10, 0.85), m_wood, bevel=0.01, rot=(0.14, 0.12, 0))
    add_box("leg_r", (0.07, 0.07, 1.75), (0.34, -0.10, 0.85), m_wood, bevel=0.01, rot=(0.14, -0.12, 0))
    add_box("leg_b", (0.07, 0.07, 1.70), (0, 0.38, 0.82), m_wood, bevel=0.01, rot=(-0.28, 0, 0))
    add_box("ledge", (0.92, 0.14, 0.06), (0, -0.12, 0.88), m_wood, bevel=0.01)
    # Framed masterpiece
    add_box("frame", (0.86, 0.06, 0.68), (0, -0.10, 1.24), m_gold, bevel=0.015, rot=(0.12, 0, 0))
    add_box("canvas", (0.74, 0.04, 0.56), (0, -0.12, 1.24), m_canvas, bevel=0.0, rot=(0.12, 0, 0))
    add_box("art_sky", (0.64, 0.02, 0.26), (0, -0.135, 1.34), m_art1, bevel=0.0, rot=(0.12, 0, 0))
    add_sphere("art_sun", 0.09, (0.16, -0.145, 1.37), m_art2)
    export_glb("study_easel.glb")


def build_pickup_items():
    # 1. Wind-up Toy
    clear_scene()
    m_red = make_mat("toy_red", (0.92, 0.24, 0.22), 0.35)
    m_gold = make_mat("toy_gold", (0.95, 0.76, 0.20), 0.25, 0.7)
    m_blue = make_mat("toy_blue", (0.22, 0.62, 0.88), 0.35)
    add_box("body", (0.28, 0.22, 0.26), (0, 0, 0.22), m_red, bevel=0.03)
    add_sphere("head", 0.11, (0, 0, 0.42), m_blue)
    add_cyl("key_stem", 0.02, 0.14, (0, 0.15, 0.22), m_gold, rot=(math.pi / 2, 0, 0))
    add_cyl("key_ring", 0.07, 0.02, (0, 0.22, 0.22), m_gold, rot=(0, math.pi / 2, 0))
    export_glb("item_toy.glb")

    # 2. Brass Key
    clear_scene()
    m_brass = make_mat("brass", (0.95, 0.74, 0.20), 0.22, 0.85, (0.95, 0.74, 0.20), 0.25)
    add_cyl("bow", 0.12, 0.035, (0, 0, 0.32), m_brass, rot=(math.pi / 2, 0, 0))
    add_cyl("shaft", 0.025, 0.28, (0, 0, 0.16), m_brass)
    add_box("tooth1", (0.08, 0.03, 0.04), (0.05, 0, 0.06), m_brass, bevel=0.005)
    add_box("tooth2", (0.06, 0.03, 0.04), (0.04, 0, 0.12), m_brass, bevel=0.005)
    export_glb("item_key.glb")

    # 3. Cookie Plate
    clear_scene()
    m_plate = make_mat("plate", (0.96, 0.96, 0.98), 0.2)
    m_cookie = make_mat("cookie", (0.78, 0.52, 0.26), 0.7)
    m_choc = make_mat("choc", (0.22, 0.12, 0.08), 0.5)
    add_cyl("plate", 0.22, 0.03, (0, 0, 0.05), m_plate)
    add_cyl("cookie1", 0.11, 0.04, (-0.04, 0.02, 0.09), m_cookie)
    add_cyl("cookie2", 0.10, 0.04, (0.06, -0.04, 0.11), m_cookie)
    for cx, cy, cz in ((-0.06, 0.04, 0.115), (-0.01, -0.01, 0.115), (0.08, -0.02, 0.135)):
        add_sphere(f"chip_{cx}", 0.018, (cx, cy, cz), m_choc)
    export_glb("item_cookie.glb")

    # 4. Masterpiece Drawing Scroll
    clear_scene()
    m_paper = make_mat("scroll", (0.98, 0.95, 0.84), 0.65)
    m_ribbon = make_mat("ribbon", (0.90, 0.24, 0.28), 0.45)
    m_gold = make_mat("seal", (0.95, 0.76, 0.20), 0.25, 0.7, (0.95, 0.76, 0.20), 0.35)
    add_cyl("roll", 0.09, 0.44, (0, 0, 0.14), m_paper, rot=(0, math.pi / 2, 0))
    add_cyl("ribbon", 0.098, 0.06, (0, 0, 0.14), m_ribbon, rot=(0, math.pi / 2, 0))
    add_sphere("seal", 0.045, (0, -0.10, 0.14), m_gold)
    export_glb("item_masterpiece.glb")


def build_wardrobe():
    clear_scene()
    m_wood = make_mat("wardrobe_wood", (0.46, 0.28, 0.16), 0.52)
    m_trim = make_mat("wardrobe_trim", (0.34, 0.20, 0.11), 0.48)
    m_brass = make_mat("wardrobe_brass", (0.94, 0.74, 0.22), 0.24, 0.85)
    # Main cabinet body (front faces -Y)
    add_box("body", (1.16, 0.64, 1.88), (0, 0.02, 0.96), m_wood, bevel=0.02)
    # Crown top molding
    add_box("crown", (1.24, 0.72, 0.10), (0, 0, 1.93), m_trim, bevel=0.02)
    # Base plinth
    add_box("plinth", (1.20, 0.68, 0.10), (0, 0, 0.05), m_trim, bevel=0.015)
    # Left & Right cabinet doors
    for sx in (-0.28, 0.28):
        add_box(f"door_{sx}", (0.52, 0.05, 1.66), (sx, -0.31, 0.98), m_wood, bevel=0.015)
        add_box(f"panel_{sx}", (0.36, 0.02, 1.36), (sx, -0.34, 0.98), m_trim, bevel=0.01)
        add_cyl(f"knob_{sx}", 0.032, 0.05, (sx * 0.25, -0.37, 0.98), m_brass, rot=(math.pi / 2, 0, 0))
    export_glb("wardrobe.glb")


def build_extra_mission_items():
    # 5. Recon Clue Folder
    clear_scene()
    m_folder = make_mat("folder_manila", (0.94, 0.80, 0.44), 0.62)
    m_paper = make_mat("clue_paper", (0.98, 0.97, 0.92), 0.7)
    m_stamp = make_mat("clue_red", (0.90, 0.26, 0.24), 0.45)
    add_box("folder", (0.34, 0.42, 0.04), (0, 0, 0.05), m_folder, bevel=0.01, rot=(0, 0, 0.15))
    add_box("paper", (0.28, 0.36, 0.02), (0.02, -0.02, 0.08), m_paper, bevel=0.005, rot=(0, 0, -0.1))
    add_cyl("seal", 0.055, 0.015, (0.04, -0.04, 0.095), m_stamp)
    export_glb("item_clue.glb")

    # 6. Explorer Flashlight
    clear_scene()
    m_body = make_mat("flash_teal", (0.14, 0.68, 0.64), 0.35, 0.2)
    m_head = make_mat("flash_amber", (0.95, 0.72, 0.20), 0.28, 0.6)
    m_lens = make_mat("flash_lens", (1.0, 0.96, 0.75), 0.15, 0.0, (1.0, 0.94, 0.65), 1.4)
    add_cyl("handle", 0.055, 0.30, (0, 0, 0.12), m_body, rot=(0, math.pi / 2, 0))
    add_cone("head", 0.055, 0.095, 0.10, (0.18, 0, 0.12), m_head, rot=(0, math.pi / 2, 0))
    add_cyl("lens", 0.082, 0.02, (0.23, 0, 0.12), m_lens, rot=(0, math.pi / 2, 0))
    export_glb("item_flashlight.glb")

    # 7. Escape Backpack
    clear_scene()
    m_pack = make_mat("pack_orange", (0.94, 0.44, 0.18), 0.6)
    m_strap = make_mat("pack_navy", (0.18, 0.26, 0.42), 0.65)
    m_buckle = make_mat("pack_gold", (0.96, 0.78, 0.24), 0.25, 0.8)
    add_box("main", (0.34, 0.22, 0.42), (0, 0, 0.22), m_pack, bevel=0.05)
    add_box("pocket", (0.26, 0.10, 0.22), (0, -0.14, 0.16), m_strap, bevel=0.03)
    add_box("flap", (0.32, 0.20, 0.08), (0, -0.02, 0.42), m_strap, bevel=0.025)
    add_box("buckle", (0.08, 0.04, 0.05), (0, -0.14, 0.36), m_buckle, bevel=0.01)
    export_glb("item_backpack.glb")


build_bed()
build_desk_set()
build_sofa()
build_coffee_table()
build_tv_console()
build_bookshelf()
build_kitchen_counter()
build_fridge()
build_dining_table()
build_potted_plant()
build_garden_bush()
build_garden_shed()
build_tree_oak()
build_study_easel()
build_pickup_items()
build_wardrobe()
build_extra_mission_items()

print("All Blender GLB models generated successfully!")
