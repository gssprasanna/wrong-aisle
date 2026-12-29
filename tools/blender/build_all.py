"""Builds every Wrong Aisle model from scratch and exports GLBs to public/models.

Run:  npm run models
Optional env: PREVIEW_DIR=/some/dir  also renders one preview PNG per model.

Axes: models are authored in Blender Z-up with the FRONT toward -Y. The glTF
exporter converts to Y-up, so the front ends up on glTF +Z (Three.js "forward"
for a model that should face the player when rotation.y = 0 and the player is at +Z).
Units are metres. Origin is the floor centre of the object (wall_phone: the
centre of its back plate).
"""
import math
import os
import sys

import bpy
from mathutils import Euler, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "public", "models")
PREVIEW_DIR = os.environ.get("PREVIEW_DIR")

# ---------------------------------------------------------------- helpers


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"


_mats = {}


def mat(name, rgb, rough=0.8, metal=0.0):
    """Simple principled material, cached per scene (cleared in reset)."""
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    m.diffuse_color = (*rgb, 1)  # for workbench previews
    _mats[name] = m
    return m


def _finish(obj, name, m):
    obj.name = name
    obj.data.name = name
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.data.materials.append(m)
    for p in obj.data.polygons:
        p.use_smooth = False
    return obj


def box(name, size, loc, m, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = size
    return _finish(o, name, m)


def cyl(name, r, depth, loc, m, rot=(0, 0, 0), verts=8, r2=None):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2, depth=depth, location=loc, rotation=rot)
    return _finish(bpy.context.active_object, name, m)


def sphere(name, r, loc, m, scale=(1, 1, 1), rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=7, radius=r, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = scale
    return _finish(o, name, m)


def limb(name, a, b, r, m, verts=8, r2=None):
    """Cylinder from point a to point b."""
    a, b = Vector(a), Vector(b)
    d = b - a
    rot = d.to_track_quat("Z", "Y").to_euler()
    return cyl(name, r, d.length, (a + b) / 2, m, rot=rot, verts=verts, r2=r2)


def merge_by_material(prefix):
    """Join all mesh objects sharing a material into one node: keeps draw calls low."""
    groups = {}
    for o in list(bpy.data.objects):
        if o.type == "MESH":
            groups.setdefault(o.data.materials[0].name, []).append(o)
    for mname, objs in groups.items():
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
        o = bpy.context.active_object
        o.name = f"{prefix}_{mname.replace('MAT_', '')}"
        o.data.name = o.name


def tri_count():
    dg = bpy.context.evaluated_depsgraph_get()
    n = 0
    for o in bpy.data.objects:
        if o.type == "MESH":
            me = o.evaluated_get(dg).to_mesh()
            me.calc_loop_triangles()
            n += len(me.loop_triangles)
            o.evaluated_get(dg).to_mesh_clear()
    return n


def bounds():
    lo = Vector((1e9,) * 3)
    hi = Vector((-1e9,) * 3)
    for o in bpy.data.objects:
        if o.type == "MESH":
            for c in o.bound_box:
                w = o.matrix_world @ Vector(c)
                lo = Vector(map(min, lo, w))
                hi = Vector(map(max, hi, w))
    return lo, hi


def render_preview(name):
    lo, hi = bounds()
    centre = (lo + hi) / 2
    size = (hi - lo).length
    sc = bpy.context.scene
    # floor so "floating" is visible
    box("PREVIEW_floor", (4, 4, 0.02), (0, 0, -0.011), mat("MAT_pfloor", (0.35, 0.35, 0.35)))
    cam_d = bpy.data.cameras.new("cam")
    cam_d.lens = 50
    cam = bpy.data.objects.new("cam", cam_d)
    sc.collection.objects.link(cam)
    direction = Vector((0.8, -1.0, 0.55)).normalized()
    cam.location = centre + direction * size * 2.3
    cam.rotation_euler = (centre - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.camera = cam
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "MATERIAL"
    sc.display.shading.show_cavity = False
    sc.render.resolution_x = 640
    sc.render.resolution_y = 640
    sc.render.film_transparent = False
    sc.world = bpy.data.worlds.new("w")
    sc.world.color = (0.08, 0.08, 0.1)
    sc.render.filepath = os.path.join(PREVIEW_DIR, f"{name}.png")
    bpy.ops.render.render(write_still=True)


def export(name):
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f"{name}.glb")
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_cameras=False,
        export_lights=False,
        export_materials="EXPORT",
    )
    return path


# ---------------------------------------------------------------- figure

SKIN = (0.62, 0.6, 0.55)
UNIFORM = (0.07, 0.07, 0.09)
UNIFORM2 = (0.12, 0.12, 0.15)


def build_figure(reach):
    uni = mat("MAT_staff_uniform", UNIFORM, 0.9)
    trim = mat("MAT_staff_trim", UNIFORM2, 0.9)
    skin = mat("MAT_pale_skin", SKIN, 0.6)
    dark = mat("MAT_void", (0.0, 0.0, 0.0), 1.0)
    # legs (too thin, too long)
    for s, x in (("L", 0.09), ("R", -0.09)):
        limb(f"FIG_leg_{s}", (x, 0, 0.06), (x, 0, 0.98), 0.055, uni, r2=0.07)
        box(f"FIG_shoe_{s}", (0.1, 0.26, 0.07), (x, -0.05, 0.035), dark)
    box("FIG_hips", (0.3, 0.16, 0.16), (0, 0, 1.0), uni)
    box("FIG_body", (0.34, 0.17, 0.6), (0, 0, 1.38), uni)
    box("FIG_collar", (0.2, 0.19, 0.05), (0, 0, 1.66), trim)
    limb("FIG_neck", (0, 0, 1.66), (0, 0.0, 1.78), 0.04, skin)
    # head tilted ~22 deg to one side, elongated, with dark eye hollows
    tilt = (0, math.radians(22), 0)
    sphere("FIG_head", 0.1, (0.03, 0, 1.9), skin, scale=(0.85, 0.9, 1.3), rot=tilt)
    for s, x in (("L", 0.035), ("R", -0.035)):
        sphere(f"FIG_eye_{s}", 0.022, (0.03 + x * 0.93, -0.085, 1.93 - x * 0.37), dark, scale=(1, 0.5, 1.5))
    # arms: shoulder to hand, reaching ~0.95 m, hands to below the knee
    for s, x in (("L", 0.2), ("R", -0.2)):
        sh = (x, 0, 1.6)
        if reach and s == "R":
            hand = (x * 0.6, -0.95, 1.5)
            elbow = (x * 0.9, -0.45, 1.56)
        else:
            hand = (x * 1.2, -0.04, 0.5)
            elbow = (x * 1.1, -0.02, 1.05)
        limb(f"FIG_arm_up_{s}", sh, elbow, 0.04, uni)
        limb(f"FIG_arm_low_{s}", elbow, hand, 0.032, skin)
        d = (Vector(hand) - Vector(elbow)).normalized()
        end = Vector(hand) + d * 0.17
        limb(f"FIG_hand_{s}", hand, end, 0.03, skin, verts=6, r2=0.012)


# ---------------------------------------------------------------- ravi


def build_ravi():
    vest = mat("MAT_store_vest", (0.7, 0.12, 0.1), 0.85)
    shirt = mat("MAT_store_shirt", (0.8, 0.8, 0.76), 0.9)
    pants = mat("MAT_pants", (0.15, 0.17, 0.25), 0.9)
    skin = mat("MAT_skin", (0.55, 0.38, 0.28), 0.7)
    hair = mat("MAT_hair", (0.05, 0.04, 0.04), 1.0)
    tag = mat("MAT_name_tag", (0.95, 0.95, 0.9), 0.5)
    shoe = mat("MAT_shoes", (0.08, 0.08, 0.08), 0.9)
    wall_y = 0.24  # back touches the wall plane at y=+0.24 (glTF z=-0.24)
    hip = Vector((0, 0.05, 0.14))
    for s, x in (("L", 0.1), ("R", -0.1)):
        knee = (x * 1.1, -0.42, 0.52)
        foot = (x * 1.2, -0.62, 0.08)
        limb(f"RAVI_thigh_{s}", (x, hip.y, hip.z), knee, 0.075, pants)
        limb(f"RAVI_shin_{s}", knee, foot, 0.06, pants)
        box(f"RAVI_shoe_{s}", (0.1, 0.26, 0.08), (foot[0], foot[1] - 0.06, 0.04), shoe)
    box("RAVI_hips", (0.34, 0.24, 0.16), (0, 0.06, 0.1), pants)
    # torso slumped: leaning slightly sideways, back to the wall
    sh = Vector((0.06, 0.12, 0.66))
    limb("RAVI_torso", (0, 0.07, 0.14), sh, 0.15, shirt)
    limb("RAVI_vest", (0, 0.0, 0.2), (sh.x, sh.y - 0.07, sh.z - 0.05), 0.16, vest)
    box("RAVI_name_tag", (0.09, 0.012, 0.05), (sh.x + 0.1, sh.y - 0.2, sh.z - 0.15), tag, rot=(math.radians(-12), 0, 0))
    # head dropped forward and to the side
    head = Vector((sh.x + 0.05, sh.y - 0.1, 0.84))
    limb("RAVI_neck", sh, head - Vector((0, 0, 0.05)), 0.045, skin)
    sphere("RAVI_head", 0.11, head, skin, scale=(0.9, 1.0, 1.1), rot=(math.radians(25), math.radians(15), 0))
    sphere("RAVI_hair", 0.115, head + Vector((0, 0.03, 0.04)), hair, scale=(0.92, 0.95, 0.85), rot=(math.radians(25), math.radians(15), 0))
    # arms: one limp on the floor, one resting on a knee
    limb("RAVI_arm_up_L", (sh.x + 0.17, sh.y, sh.z - 0.05), (0.3, -0.05, 0.25), 0.05, shirt)
    limb("RAVI_arm_low_L", (0.3, -0.05, 0.25), (0.32, -0.3, 0.04), 0.04, skin)
    limb("RAVI_arm_up_R", (sh.x - 0.17, sh.y, sh.z - 0.05), (-0.25, -0.12, 0.42), 0.05, shirt)
    limb("RAVI_arm_low_R", (-0.25, -0.12, 0.42), (-0.14, -0.4, 0.56), 0.04, skin)
    assert wall_y > 0


# ---------------------------------------------------------------- props


def build_cash_register():
    body = mat("MAT_till_body", (0.55, 0.5, 0.42), 0.5, 0.3)
    dark = mat("MAT_till_dark", (0.08, 0.08, 0.08), 0.7)
    key = mat("MAT_till_keys", (0.8, 0.78, 0.7), 0.6)
    screen = mat("MAT_till_screen", (0.1, 0.5, 0.25), 0.3)
    box("TILL_base", (0.4, 0.38, 0.16), (0, 0, 0.08), body)
    box("TILL_drawer", (0.34, 0.02, 0.1), (0, -0.19, 0.08), dark)
    box("TILL_drawer_handle", (0.1, 0.02, 0.02), (0, -0.2, 0.1), key)
    box("TILL_keybed", (0.38, 0.22, 0.05), (0, -0.07, 0.185), body, rot=(math.radians(-15), 0, 0))
    for r in range(3):
        for c in range(4):
            box(f"TILL_key_{r}{c}", (0.05, 0.04, 0.02), (-0.12 + c * 0.08, -0.14 + r * 0.06, 0.21 + r * 0.016), key, rot=(math.radians(-15), 0, 0))
    box("TILL_screen_back", (0.2, 0.06, 0.12), (0, 0.11, 0.3), dark)
    box("TILL_screen", (0.17, 0.01, 0.08), (0, 0.078, 0.3), screen, rot=(math.radians(-10), 0, 0))
    box("TILL_stem", (0.06, 0.06, 0.1), (0, 0.11, 0.22), body)


def build_wall_phone():
    beige = mat("MAT_phone_beige", (0.78, 0.7, 0.52), 0.45)
    dark = mat("MAT_phone_dark", (0.1, 0.1, 0.1), 0.6)
    cord = mat("MAT_phone_cord", (0.72, 0.64, 0.46), 0.5)
    # back face at y=0 (glTF z=0), body projects toward -Y (glTF +Z)
    box("PHONE_plate", (0.2, 0.02, 0.28), (0, -0.01, 0), beige)
    box("PHONE_body", (0.16, 0.08, 0.22), (0, -0.06, -0.02), beige)
    box("PHONE_dial", (0.08, 0.012, 0.08), (0, -0.106, -0.05), dark)
    for s, x in (("L", 0.075), ("R", -0.075)):
        box(f"PHONE_cradle_{s}", (0.03, 0.05, 0.05), (x, -0.07, 0.1), beige)
    # handset resting on the cradle
    box("PHONE_handset", (0.05, 0.05, 0.22), (0, -0.095, 0.1), dark)
    for s, z in (("top", 0.2), ("bot", 0.0)):
        box(f"PHONE_cup_{s}", (0.06, 0.06, 0.05), (0, -0.095, z), dark)
    # coiled cord as a spiral of small rings going down the side
    for i in range(14):
        a = i * 0.9
        box(f"PHONE_coil_{i}", (0.02, 0.02, 0.02), (0.1 + 0.015 * math.cos(a), -0.04 - 0.02 * math.sin(a), -0.04 - i * 0.015), cord)
    limb("PHONE_cord_up", (0.1, -0.04, -0.04), (0.06, -0.1, -0.02), 0.006, cord, verts=5)


def build_shopping_cart():
    metal = mat("MAT_cart_metal", (0.62, 0.64, 0.66), 0.35, 0.8)
    plastic = mat("MAT_cart_plastic", (0.75, 0.1, 0.08), 0.6)
    black = mat("MAT_cart_wheel", (0.05, 0.05, 0.05), 0.9)
    L, W = 0.9, 0.5  # basket length (Y) and width (X)
    t = 0.012
    # basket floor grid and sloped sides (frame bars)
    for i in range(7):
        box(f"CART_floorbar_{i}", (W, t, t), (0, -L / 2 + i * L / 6 - 0.0, 0.4), metal)
    for i in range(4):
        box(f"CART_floorrail_{i}", (t, L, t), (-W / 2 + i * W / 3, 0, 0.4), metal)
    for sx in (-1, 1):
        for z in (0.55, 0.7, 0.82):
            w = W / 2 + (z - 0.4) * 0.12
            box(f"CART_side_{sx}_{z}", (t, L + (z - 0.4) * 0.1, t), (sx * w, 0, z), metal)
        for i in range(6):
            y = -L / 2 + i * L / 5
            limb(f"CART_sidebar_{sx}_{i}", (sx * W / 2, y, 0.4), (sx * (W / 2 + 0.05), y, 0.82), 0.007, metal, verts=5)
    for z in (0.55, 0.7, 0.82):
        for sy in (-1, 1):
            w = W / 2 + (z - 0.4) * 0.12
            box(f"CART_end_{sy}_{z}", (2 * w, t, t), (0, sy * (L / 2 + (z - 0.4) * 0.05), z), metal)
    # handle at the back (+Y), plastic grip
    box("CART_handle", (W + 0.12, 0.03, 0.03), (0, L / 2 + 0.05, 0.95), plastic)
    for sx in (-1, 1):
        limb(f"CART_handle_post_{sx}", (sx * (W / 2 + 0.05), L / 2 + 0.03, 0.8), (sx * (W / 2 + 0.06), L / 2 + 0.05, 0.95), 0.012, metal, verts=6)
        # chassis rails and wheels
        box(f"CART_chassis_{sx}", (0.02, L, 0.02), (sx * 0.22, 0, 0.17), metal)
        for sy in (-1, 1):
            y = sy * 0.38
            limb(f"CART_leg_{sx}_{sy}", (sx * 0.22, y, 0.17), (sx * 0.22, y, 0.1), 0.01, metal, verts=5)
            cyl(f"CART_wheel_{sx}_{sy}", 0.05, 0.03, (sx * 0.22, y, 0.05), black, rot=(0, math.radians(90), 0), verts=10)
    for i in range(2):
        box(f"CART_chassis_cross_{i}", (0.44, 0.02, 0.02), (0, -0.38 + i * 0.76, 0.17), metal)
        for sx in (-1, 1):
            limb(f"CART_uprt_{i}_{sx}", (sx * 0.22, -0.38 + i * 0.76, 0.17), (sx * 0.26, -0.38 + i * 0.76, 0.4), 0.008, metal, verts=5)


def build_wet_floor_sign():
    yellow = mat("MAT_sign_yellow", (0.95, 0.78, 0.05), 0.5)
    black = mat("MAT_sign_mark", (0.05, 0.05, 0.05), 0.7)
    h, tilt = 0.6, math.radians(14)
    for sy in (-1, 1):
        # each panel leans inward; top edges meet at the apex
        z = h / 2
        y = sy * (h / 2) * math.tan(tilt)
        box(f"SIGN_panel_{sy}", (0.3, 0.015, h), (0, y, z), yellow, rot=(sy * tilt, 0, 0))
        box(f"SIGN_foot_{sy}", (0.3, 0.05, 0.02), (0, sy * 0.15, 0.01), yellow)
    # warning mark on the front panel (-Y), following its lean
    def front_y(z):
        return -(h - z) * math.tan(tilt) - 0.012

    box("SIGN_mark_bar", (0.04, 0.01, 0.18), (0, front_y(0.38), 0.38), black, rot=(-tilt, 0, 0))
    box("SIGN_mark_dot", (0.04, 0.01, 0.04), (0, front_y(0.2), 0.2), black, rot=(-tilt, 0, 0))


def build_mop_bucket():
    yellow = mat("MAT_bucket_yellow", (0.92, 0.72, 0.05), 0.5)
    grey = mat("MAT_wringer_grey", (0.4, 0.42, 0.45), 0.4, 0.6)
    wood = mat("MAT_mop_handle", (0.55, 0.4, 0.22), 0.8)
    cloth = mat("MAT_mop_head", (0.85, 0.85, 0.8), 1.0)
    wheel = mat("MAT_bucket_wheel", (0.05, 0.05, 0.05), 0.9)
    water = mat("MAT_dirty_water", (0.2, 0.22, 0.15), 0.1)
    cyl("BUCKET_body", 0.2, 0.4, (0, 0, 0.27), yellow, verts=12, r2=0.25)
    cyl("BUCKET_water", 0.2, 0.01, (0, 0, 0.45), water, verts=12)
    # wringer on the back (+Y)
    box("BUCKET_wringer_base", (0.34, 0.12, 0.05), (0, 0.27, 0.46), grey)
    box("BUCKET_wringer_side_L", (0.02, 0.12, 0.2), (0.14, 0.27, 0.56), grey)
    box("BUCKET_wringer_side_R", (0.02, 0.12, 0.2), (-0.14, 0.27, 0.56), grey)
    box("BUCKET_wringer_lever", (0.02, 0.02, 0.25), (0.14, 0.34, 0.65), grey, rot=(math.radians(25), 0, 0))
    for sx in (-1, 1):
        for sy in (-1, 1):
            cyl(f"BUCKET_wheel_{sx}_{sy}", 0.035, 0.03, (sx * 0.14, sy * 0.14, 0.035), wheel, rot=(0, math.radians(90), 0), verts=8)
            box(f"BUCKET_wheel_mount_{sx}_{sy}", (0.04, 0.04, 0.04), (sx * 0.14, sy * 0.14, 0.07), grey)
    # mop leaning on the front-left rim
    base = Vector((0.1, -0.4, 0.04))
    top = Vector((0.12, -0.2, 1.2))
    limb("MOP_handle", base + Vector((0, 0, 0.1)), top, 0.012, wood, verts=6)
    box("MOP_head", (0.14, 0.14, 0.1), (0.1, -0.4, 0.05), cloth)
    for i in range(5):
        box(f"MOP_strand_{i}", (0.02, 0.02, 0.14), (0.04 + i * 0.03, -0.4, 0.07), cloth)


def build_cardboard_boxes():
    card = mat("MAT_cardboard", (0.58, 0.42, 0.24), 0.95)
    card2 = mat("MAT_cardboard_dark", (0.45, 0.32, 0.18), 0.95)
    tape = mat("MAT_tape", (0.7, 0.55, 0.3), 0.4)
    # bottom box, closed
    box("BOX_a", (0.5, 0.4, 0.3), (0, 0, 0.15), card)
    box("BOX_a_tape", (0.08, 0.41, 0.005), (0, 0, 0.3025), tape)
    # second box, closed, stacked and slightly twisted
    box("BOX_b", (0.4, 0.34, 0.26), (0.02, 0.0, 0.43), card, rot=(0, 0, math.radians(8)))
    box("BOX_b_tape", (0.07, 0.35, 0.005), (0.02, 0, 0.5625), tape, rot=(0, 0, math.radians(8)))
    # third box: open, on the floor beside the stack, with flaps
    ox, oy = 0.55, -0.05
    w, d, h, t = 0.38, 0.3, 0.26, 0.012
    box("BOX_c_bottom", (w, d, t), (ox, oy, t / 2), card)
    box("BOX_c_front", (w, t, h), (ox, oy - d / 2, h / 2), card)
    box("BOX_c_back", (w, t, h), (ox, oy + d / 2, h / 2), card)
    box("BOX_c_left", (t, d, h), (ox - w / 2, oy, h / 2), card)
    box("BOX_c_right", (t, d, h), (ox + w / 2, oy, h / 2), card)
    box("BOX_c_inside", (w - 0.03, d - 0.03, 0.004), (ox, oy, 0.02), card2)
    for sy, ang in ((-1, -1), (1, 1)):
        box(f"BOX_c_flap_{sy}", (w, 0.15, t), (ox, oy + sy * (d / 2 + 0.07), h + 0.03), card2, rot=(ang * math.radians(-30) * -1, 0, 0))
    for sx in (-1, 1):
        box(f"BOX_c_sflap_{sx}", (0.12, d, t), (ox + sx * (w / 2 + 0.05), oy, h + 0.02), card2, rot=(0, sx * math.radians(25), 0))


MODELS = {
    "figure_stand": lambda: build_figure(False),
    "figure_reach": lambda: build_figure(True),
    "ravi_sitting": build_ravi,
    "cash_register": build_cash_register,
    "wall_phone": build_wall_phone,
    "shopping_cart": build_shopping_cart,
    "wet_floor_sign": build_wet_floor_sign,
    "mop_bucket": build_mop_bucket,
    "cardboard_boxes": build_cardboard_boxes,
}
# triangle budgets from the brief
BUDGET = {"figure_stand": 8000, "figure_reach": 8000, "ravi_sitting": 8000}
# props keep their parts as separate named nodes except the high-part-count ones
MERGE = {"shopping_cart": "CART", "cardboard_boxes": "BOX", "mop_bucket": "BUCKET"}


def main():
    only = [a for a in sys.argv[sys.argv.index("--") + 1:]] if "--" in sys.argv else []
    if PREVIEW_DIR:
        os.makedirs(PREVIEW_DIR, exist_ok=True)
    total = 0
    failed = False
    for name, fn in MODELS.items():
        if only and name not in only:
            continue
        reset_scene()
        _mats.clear()
        fn()
        if name in MERGE:
            merge_by_material(MERGE[name])
        tris = tri_count()
        lo, hi = bounds()
        path = export(name)
        size = os.path.getsize(path)
        total += size
        ok = tris <= BUDGET.get(name, 3000)
        failed |= not ok
        print(f"MODEL {name}: {size} bytes, {tris} tris, bbox x[{lo.x:.2f},{hi.x:.2f}] y[{lo.y:.2f},{hi.y:.2f}] z[{lo.z:.2f},{hi.z:.2f}] {'OK' if ok else 'OVER BUDGET'}")
        if PREVIEW_DIR:
            render_preview(name)
    print(f"TOTAL {total} bytes")
    if failed:
        sys.exit(1)


main()
