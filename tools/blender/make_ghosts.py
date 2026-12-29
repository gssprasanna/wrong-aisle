"""
The three ghosts of Wrong Aisle, made with MPFB: public/models/ghosts/{clerk,listener,mannequin}.glb.

    tools/blender/run-mpfb.sh tools/blender/make_ghosts.py clerk listener mannequin     (any subset)

Helpers: tools/blender/wg_lib.py. Poses and clips are written in the game's ghost frame (see wg_lib docstring).
Bone names: MPFB game_engine rig plus a `jaw` bone added here (child of head).
"""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Vector

import mpfb_common as mh
import wg_lib as wg

OUT = "public/models/ghosts"
S = math.sin
C = math.cos
TAU = math.tau


def probe(human, rig, label=""):
    ws = wg.world_verts(human)
    print("PROBE", label, "height", round(float(ws[:, 2].max()), 3), "arm span x", round(float(np.abs(ws[:, 0]).max()), 3))


def landmarks(human) -> dict:
    g = lambda n: wg.vg_center(human, n)  # noqa: E731
    lo, up = g("helper-lower-teeth"), g("helper-upper-teeth")
    return {
        "chin": g("joint-jaw"), "eye_l": g("joint-l-eye"), "eye_r": g("joint-r-eye"), "head": g("joint-head"),
        "mouth_z": (lo.z + up.z) / 2, "teeth_lo": lo, "teeth_up": up,
        "upperlid_l": g("joint-l-upperlid"),
    }


def face_jaw(human, rig, lm, reach=0.012, skin=True):
    hinge = Vector((0, lm["head"].y + 0.02, lm["mouth_z"] + 0.035))
    wg.add_jaw(human, rig, hinge, lm["mouth_z"], lm["chin"].z, reach=reach, skin=skin)
    return hinge


def mesh_part(kind, loc, scale, mat, name, rot=(0, 0, 0), **kw):
    """A primitive placed in world space with a material (sphere, cone, cylinder)."""
    if kind == "sphere":
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=1.0, location=loc, rotation=rot)
    elif kind == "cone":
        bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=kw.get("r", 0.004), radius2=0.0005, depth=kw.get("d", 0.014), location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = scale
    bpy.ops.object.transform_apply(scale=True, rotation=True)
    o.name = name
    o.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return o


def join(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    out = bpy.context.active_object
    out.name = name
    return out


# --------------------------------------------------------------------------- shared posing

def stand():
    """The standing base pose all clips start from: arms hang (the A-pose rest has them out and the elbows forward)."""
    return {
        "upperarm_l": (0, 0, 40), "upperarm_r": (0, 0, -40),
        "lowerarm_l": (-38, 0, 0), "lowerarm_r": (-38, 0, 0),
    }


def add(p: dict, bone: str, rx=0.0, ry=0.0, rz=0.0):
    a = p.get(bone, (0, 0, 0))
    p[bone] = (a[0] + rx, a[1] + ry, a[2] + rz)


def gait(p, ph, *, stride, knee, bob, arm, lean, sway, hip_twist=0.0, lift=0.0):
    """Biped walk: legs, feet, pelvis bob, arm swing, spine counter-twist. `ph` is 0..1."""
    t = TAU * ph
    for side, sgn in (("l", 1), ("r", -1)):
        th = stride * S(t) * sgn
        flex = knee * max(0.0, C(t) * sgn) + 4
        add(p, f"thigh_{side}", th, 0, 0)
        add(p, f"calf_{side}", -flex, 0, 0)
        add(p, f"foot_{side}", -0.7 * (th - flex), 0, 0)
        add(p, f"upperarm_{side}", -arm * S(t) * sgn, 0, 0)
        add(p, f"lowerarm_{side}", -abs(arm) * 0.25 * (1 + S(t) * sgn), 0, 0)
    add(p, "pelvis", 0, hip_twist * S(t), sway * 0.5 * S(t))
    add(p, "spine_02", 0, -hip_twist * 1.3 * S(t), -sway * S(t))
    for b, f in (("spine_01", 0.25), ("spine_02", 0.4), ("spine_03", 0.35)):
        add(p, b, -lean * f, 0, 0)
    p["pelvis_loc"] = (0, -bob * abs(S(t)) - lift, 0)


def hand_curl(p, side, amount):
    """Close a hand: finger bones curl about their own X axis."""
    for f in ("index", "middle", "ring", "pinky"):
        for k, k_amt in ((1, 1.0), (2, 1.2), (3, 0.8)):
            p[f"~{f}_0{k}_{side}"] = (amount * k_amt, 0, 0)
    p[f"~thumb_01_{side}"] = (amount * 0.3, 0, 0)


def bake_clips(rig, specs):
    """specs = [(name, frames, pose_fn, loop)]. Every clip keys the union of all bones, so crossfades never leave
    a bone stuck at the previous clip's value."""
    sampled = {n: [fn(i / fr if loop else i / max(1, fr - 1)) for i in range(fr)] for n, fr, fn, loop in specs}
    union = set()
    for poses in sampled.values():
        for pp in poses:
            union |= set(pp) - {"pelvis_loc"}
    for n, fr, fn, loop in specs:
        def fill(ph, fn=fn):
            pp = dict(fn(ph))
            for b in union:
                pp.setdefault(b, (0, 0, 0))
            return pp
        wg.make_clip(rig, n, fr, fill, loop=loop)


# --------------------------------------------------------------------------- clerk

def clerk_pose(mode, ph):
    p = stand()
    t = TAU * ph
    # starved and hunched: head bowed forward and tilted, jaw hanging a little
    add(p, "neck_01", -22, 0, 6)
    add(p, "head", -16, 0, 10)
    p["jaw"] = (-14, 0, 0)
    if mode == "idle":
        add(p, "spine_03", -10 + 2 * S(t), 0, 1.5 * S(t))
        add(p, "head", 3 * S(t * 2), 0, 2 * S(t))
        add(p, "upperarm_l", 2 * S(t), 0, 0)
        p["pelvis_loc"] = (0, 0, 0)
        add(p, "thigh_l", -2, 0, 3)
        add(p, "thigh_r", -2, 0, -3)
    elif mode == "walk":
        gait(p, ph, stride=24, knee=34, bob=0.02, arm=9, lean=12, sway=4, hip_twist=5)
        add(p, "head", 6 * S(t * 2), 0, 5 * S(t))
    elif mode == "run":
        gait(p, ph, stride=40, knee=70, bob=0.05, arm=30, lean=32, sway=6, hip_twist=9)
        add(p, "head", -6, 6 * S(t), 10 * S(t))
        add(p, "neck_01", -10, 0, 0)
    elif mode == "search":
        add(p, "spine_03", -8, 28 * S(t), 3)
        add(p, "neck_01", 0, 20 * S(t * 2 + 1), 0)
        add(p, "head", 0, 25 * S(t * 2 + 1), 4 * S(t * 4))
        p["pelvis_loc"] = (0, 0, 0)
    # the right hand grips the dead torch; the arm hangs forward a little
    add(p, "upperarm_r", 8, 0, 6)
    add(p, "lowerarm_r", 22, 0, 0)
    hand_curl(p, "r", 62)
    hand_curl(p, "l", 14 + (6 * S(t) if mode == "idle" else 0))
    return p


def tint(img, mul, add_=(0, 0, 0), noise_amt=0.0, seed=1):
    a = wg.pixels(img)
    h, w = a.shape[:2]
    lum = (a[..., 0] * 0.3 + a[..., 1] * 0.59 + a[..., 2] * 0.11)[..., None]
    a[..., :3] = a[..., :3] * np.array(mul) + np.array(add_)
    if noise_amt:
        n = wg.noise(h, w, seed, 6, 5)[..., None]
        a[..., :3] *= 1 - noise_amt + noise_amt * 2 * n
    del lum
    wg.put_pixels(img, a)


def image_of_object(o):
    for m in o.data.materials:
        im = mh.image_of(m)
        if im:
            return im
    return None


def obj_named(human, key):
    for o in wg.meshes(human):
        if key in o.name:
            return o
    raise KeyError(key)


def stains(img, seed, count, color, rmin, rmax, alpha=0.7):
    a = wg.pixels(img)
    h, w = a.shape[:2]
    rng = np.random.default_rng(seed)
    for _ in range(count):
        cx, cy, r = rng.random() * w, rng.random() * h, rng.uniform(rmin, rmax)
        x0, x1, y0, y1 = int(max(0, cx - r)), int(min(w, cx + r)), int(max(0, cy - r)), int(min(h, cy + r))
        yy, xx = np.mgrid[y0:y1, x0:x1]
        k = np.clip(1 - np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / r, 0, 1)[..., None] ** 1.5 * alpha
        a[y0:y1, x0:x1, :3] = a[y0:y1, x0:x1, :3] * (1 - k) + np.array(color) * k
    wg.put_pixels(img, a)


def build_clerk():
    mh.clear_scene()
    human, rig = mh.make_human(
        mh.macro(gender=1.0, age=0.62, muscle=0.0, weight=0.0, proportions=0.5, height=0.6, caucasian=0.5, asian=0.3, african=0.2),
        skin="naim_abbassi_zombie_skin",
        assets=[("eyes", "high-poly"), ("teeth", "teeth_base"), ("tongue", "tongue01"),
                ("clothes", "namuhekam_male_polo_shirt"), ("clothes", "toigo_wool_pants"), ("clothes", "shoes01")],
    )
    wg.bake_shape_keys(human)
    wg.no_scale_inherit(rig, ["head", "foot_l", "foot_r"])
    wg.reshape(human, rig, {
        "neck_01": (1.0, 1.7, 1.0),
        "upperarm_l": (1.0, 1.12, 1.0), "upperarm_r": (1.0, 1.12, 1.0),
        "lowerarm_l": (1.0, 1.25, 1.0), "lowerarm_r": (1.0, 1.25, 1.0),
        "hand_l": (1.0, 1.35, 1.0), "hand_r": (1.0, 1.35, 1.0),
        "spine_02": (1.0, 1.1, 1.0), "spine_03": (1.0, 1.1, 1.0),
        "calf_l": (1.0, 1.08, 1.0), "calf_r": (1.0, 1.08, 1.0),
    })
    probe(human, rig, "clerk")
    lm = landmarks(human)
    face_jaw(human, rig, lm)

    # --- skin: grey-green and rotten, dark sunken eyes, stained mouth
    skin = wg.body_image(human)
    tint(skin, (0.55, 0.66, 0.56), (0.0, 0.0, 0.0), 0.45, 3)
    stains(skin, 5, 90, (0.10, 0.12, 0.08), 20, 90, 0.55)
    stains(skin, 6, 25, (0.30, 0.04, 0.05), 10, 40, 0.5)
    a = wg.pixels(skin)
    for eye in (lm["eye_l"], lm["eye_r"]):
        wg.draw_dots(a, wg.uv_of_points(human, np.array([[eye.x, eye.y - 0.03, eye.z - 0.012]])), 70, (0.03, 0.04, 0.03), 0.55)
    wg.draw_dots(a, wg.uv_of_points(human, np.array([[0, lm["chin"].y + 0.01, lm["chin"].z + 0.02]])), 55, (0.18, 0.02, 0.03), 0.6)
    wg.put_pixels(skin, a)
    # --- milky eyes
    eyes = image_of_object(obj_named(human, "high-poly"))
    a = wg.pixels(eyes)
    n = wg.noise(*a.shape[:2], 9, 10, 3)[..., None]
    a[..., :3] = np.array([0.80, 0.84, 0.80]) * (0.88 + 0.2 * n)
    wg.put_pixels(eyes, a)
    # --- staff shirt: Lucky Mart dull red, filthy; trousers dark
    shirt = image_of_object(obj_named(human, "shirt"))
    tint(shirt, (0.62, 0.11, 0.09), (0.0, 0.0, 0.0), 0.5, 11)
    stains(shirt, 12, 60, (0.04, 0.02, 0.02), 25, 110, 0.6)
    stains(shirt, 13, 12, (0.20, 0.03, 0.03), 30, 110, 0.8)
    pants = image_of_object(obj_named(human, "pants"))
    tint(pants, (0.30, 0.31, 0.34), (0, 0, 0), 0.5, 21)
    stains(pants, 22, 50, (0.03, 0.03, 0.02), 25, 100, 0.6)
    shoes = image_of_object(obj_named(human, "shoes"))
    tint(shoes, (0.25, 0.22, 0.2), (0, 0, 0), 0.4, 31)

    # --- the dead torch in the right hand (skinned to hand_r)
    hand = rig.data.bones["hand_r"]
    palm = (hand.head_local + rig.data.bones["middle_01_r"].head_local) / 2
    bpy.ops.mesh.primitive_cylinder_add(radius=0.028, depth=0.30, vertices=14, location=palm, rotation=(math.radians(90), 0, 0))
    body = bpy.context.active_object
    bpy.ops.mesh.primitive_cylinder_add(radius=0.05, depth=0.08, vertices=14, location=palm + Vector((0, -0.19, 0)), rotation=(math.radians(90), 0, 0))
    head = bpy.context.active_object
    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    head.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    torch = bpy.context.active_object
    torch.name = "dead_torch"
    torch.data.materials.append(wg.new_material("torch_metal", (0.05, 0.05, 0.055), 0.45, 0.8))
    wg.rigid_part(human, rig, torch, "hand_r")

    bake_clips(rig, [(m, f, lambda ph, m=m: clerk_pose(m, ph), True) for m, f in (("idle", 48), ("walk", 24), ("run", 16), ("search", 96))])
    return human, rig



# --------------------------------------------------------------------------- listener

LEGS = {"thigh": 0.45, "calf": 0.45}


def hip_drop(theta, k):
    """How far the pelvis sinks when the thigh swings forward `theta` and the knee bends `k` (degrees), feet planted."""
    lt, lc = LEGS["thigh"], LEGS["calf"]
    return lt + lc - (lt * C(math.radians(theta)) + lc * C(math.radians(theta - k)))


def listener_pose(mode, ph):
    p = stand()
    t = TAU * ph
    p["jaw"] = (0, 0, 0)
    if mode in ("idle", "walk", "search", "gape"):
        th, kn = 38, 62
        for sd in "lr":
            add(p, f"thigh_{sd}", th, 0, 6 if sd == "l" else -6)
            add(p, f"calf_{sd}", -kn)
            add(p, f"foot_{sd}", -(th - kn) * 0.8)
        for b, v in (("spine_01", -16), ("spine_02", -22), ("spine_03", -20)):
            add(p, b, v)
        add(p, "neck_01", 38)
        add(p, "head", 18)
        for sd, sg in (("l", 1), ("r", -1)):
            add(p, f"upperarm_{sd}", 38, 0, -12 * sg)
            add(p, f"lowerarm_{sd}", 12)
            hand_curl(p, sd, 38)
        p["pelvis_loc"] = (0, -hip_drop(th, kn), 0)
        if mode == "idle":
            add(p, "spine_03", 2 * S(t))
            add(p, "head", 0, 4 * S(t), 2 * S(t * 2))
            p["pelvis_loc"] = (0, -hip_drop(th, kn) + 0.01 * S(t), 0)
            p["jaw"] = (-4 - 4 * max(0, S(t * 3)), 0, 0)
        elif mode == "walk":
            q = {}
            gait(q, ph, stride=26, knee=40, bob=0.02, arm=20, lean=0, sway=6, hip_twist=8)
            for b, v in q.items():
                if b == "pelvis_loc":
                    continue
                add(p, b, *v)
            add(p, "head", 0, 10 * S(t * 2), 0)
            p["pelvis_loc"] = (0, -hip_drop(th, kn) - 0.02 * abs(S(t)), 0)
        elif mode == "gape":
            p["jaw"] = (-58, 0, 0)
            add(p, "head", 15)
        else:
            add(p, "spine_03", 0, 30 * S(t), 0)
            add(p, "neck_01", 0, 25 * S(t * 2 + 1), 0)
            add(p, "head", 0, 30 * S(t * 2 + 1), 0)
            p["jaw"] = (-6 - 6 * max(0, S(t * 5)), 0, 0)
    elif mode == "run":
        # a gallop on all fours: hands and feet land in pairs
        th, kn = 62, 98
        for sd in "lr":
            add(p, f"thigh_{sd}", th + 28 * S(t + (0.5 if sd == "r" else 0.35)), 0, 10 if sd == "l" else -10)
            add(p, f"calf_{sd}", -kn - 22 * S(t + 1.4))
            add(p, f"foot_{sd}", 40)
        for b, v in (("spine_01", -32), ("spine_02", -34), ("spine_03", -34)):
            add(p, b, v + 8 * S(t + 1))
        add(p, "neck_01", 60)
        add(p, "head", 25)
        for sd, sg in (("l", 1), ("r", -1)):
            ph2 = t + (0.0 if sd == "l" else 0.4)
            add(p, f"upperarm_{sd}", 66 + 24 * S(ph2), 0, -10 * sg)
            add(p, f"lowerarm_{sd}", 10 + 24 * max(0, -S(ph2)))
            add(p, f"hand_{sd}", 30)
            hand_curl(p, sd, 30)
        p["pelvis_loc"] = (0, -hip_drop(th, kn) - 0.03 + 0.04 * S(t + 1), 0)
        p["jaw"] = (-24, 0, 0)
    return p


def sink_vertices(human, centers_fn):
    pass


def build_listener():
    mh.clear_scene()
    human, rig = mh.make_human(
        mh.macro(gender=0.6, age=0.85, muscle=0.0, weight=0.0, proportions=0.0, height=0.45, caucasian=0.5, asian=0.3, african=0.2),
        skin="reizibarrientos_white_walker_skin",
        assets=[("eyes", "low-poly"), ("clothes", "cortu_jeans_shorts")],
    )
    wg.bake_shape_keys(human)
    wg.no_scale_inherit(rig, ["head", "foot_l", "foot_r"])
    wg.reshape(human, rig, {
        "upperarm_l": (1.0, 1.2, 1.0), "upperarm_r": (1.0, 1.2, 1.0),
        "lowerarm_l": (1.0, 1.3, 1.0), "lowerarm_r": (1.0, 1.3, 1.0),
        "hand_l": (1.0, 1.7, 1.0), "hand_r": (1.0, 1.7, 1.0),
        "neck_01": (1.0, 1.25, 1.0),
        "spine_02": (1.0, 1.1, 1.0), "spine_03": (1.0, 1.1, 1.0),
    })
    probe(human, rig, "listener")
    lb = rig.data.bones
    LEGS["thigh"] = (lb["thigh_l"].tail_local - lb["thigh_l"].head_local).length
    LEGS["calf"] = (lb["calf_l"].tail_local - lb["calf_l"].head_local).length
    lm = landmarks(human)
    # The real lower face (chin, lip, cheek skin) moves to the jaw bone, like the clerk: the gape is a hinge of the
    # actual head mesh, not a prosthetic glued under the chin. Only teeth/tongue/mouth-hollow are separate meshes.
    hinge = face_jaw(human, rig, lm, skin=True)
    ws0 = wg.world_verts(human)
    near = ws0[(np.abs(ws0[:, 0]) < 0.012) & (np.abs(ws0[:, 2] - lm["mouth_z"]) < 0.006)]
    face_y = float(near[:, 1].min())
    mz = lm["mouth_z"]
    black = wg.new_material("mouth_hollow", (0.01, 0.0, 0.004), 0.9)
    gum = wg.new_material("jaw_gum", (0.36, 0.08, 0.1), 0.35)
    bone = wg.new_material("listener_teeth", (0.62, 0.58, 0.45), 0.5)
    hollow = mesh_part("sphere", (0, face_y + 0.004, mz + 0.004), (0.031, 0.016, 0.022), black, "mouth_hollow")
    wg.rigid_part(human, rig, hollow, "head")
    upper = [mesh_part("cone", (x, face_y + 0.002 + 0.0012 * (x / 0.003) ** 2 * 0 - abs(x) * 0.12, mz + 0.022), (1, 1, 1), bone, "upper_tooth",
                       rot=(math.radians(180), 0, 0), r=0.0034, d=0.012 + 0.003 * (i % 2)) for i, x in enumerate(np.linspace(-0.024, 0.024, 9))]
    wg.rigid_part(human, rig, join(upper, "upper_teeth"), "head")
    # Teeth and tongue hang from the real jaw (skinned above), dropping out of the mouth as it opens.
    tongue = mesh_part("sphere", (0, face_y + 0.03, mz - 0.004), (0.02, 0.03, 0.008), gum, "tongue")
    lower = [mesh_part("cone", (x, face_y + 0.004 + abs(x) * 0.2, mz - 0.006), (1, 1, 1), bone, "lower_tooth", r=0.0036, d=0.014 + 0.004 * ((i + 1) % 2))
             for i, x in enumerate(np.linspace(-0.026, 0.026, 9))]
    wg.rigid_part(human, rig, join([tongue] + lower, "lower_jaw"), "jaw")
    # ribs: grooves between the ribs on the chest and flanks
    ws = wg.world_verts(human)
    zb = rig.data.bones
    z0, z1 = zb["spine_02"].head_local.z - 0.06, zb["spine_03"].tail_local.z - 0.02
    cy = zb["spine_02"].head_local.y
    front = ws[:, 1] < cy + 0.04
    zone = (ws[:, 2] > z0) & (ws[:, 2] < z1) & (np.abs(ws[:, 0]) < 0.2) & front
    groove = np.maximum(0, np.cos((ws[:, 2] - z0) / 0.042 * TAU)) ** 1.5
    d = np.array([ws[:, 0], ws[:, 1] - cy, np.zeros(len(ws))]).T
    d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6)
    ws[zone] -= (d * 0.0075 * groove[:, None])[zone]
    wg.set_world_verts(human, ws)

    skin = wg.body_image(human)
    tint(skin, (0.80, 0.80, 0.80), (0.0, 0.0, 0.0), 0.4, 7)
    stains(skin, 8, 70, (0.30, 0.34, 0.42), 20, 80, 0.4)   # bluish veins/bruising
    stains(skin, 9, 15, (0.18, 0.04, 0.05), 8, 30, 0.35)
    a = wg.pixels(skin)
    for eye in (lm["eye_l"], lm["eye_r"]):
        wg.draw_dots(a, wg.uv_of_points(human, np.array([[eye.x, eye.y - 0.03, eye.z - 0.004]])), 60, (0.05, 0.04, 0.06), 0.6)
    wg.put_pixels(skin, a)
    eyes = image_of_object(obj_named(human, "low-poly"))
    a = wg.pixels(eyes)
    a[..., :3] = np.array([0.55, 0.55, 0.58])
    wg.put_pixels(eyes, a)
    rags = image_of_object(obj_named(human, "shorts"))
    tint(rags, (0.40, 0.38, 0.34), (0, 0, 0), 0.6, 41)
    stains(rags, 42, 50, (0.05, 0.03, 0.02), 25, 100, 0.7)

    # sewn eyelids: a flat patch over each eye with a black seam and cross stitches
    img = bpy.data.images.new("sewn_lid", 256, 128)
    px = np.zeros((128, 256, 4), dtype=np.float32)
    px[..., :3] = np.array([0.50, 0.50, 0.54]) * (0.85 + 0.3 * wg.noise(128, 256, 4, 6, 3))[..., None]
    px[..., 3] = 1
    px[56:60, 12:244, :3] = (0.015, 0.01, 0.012)
    for sx in range(24, 232, 24):
        px[34:94, sx:sx + 3, :3] = (0.015, 0.01, 0.012)
    px[:, :, :3] *= (np.clip(1.15 - np.hypot((np.arange(256) - 128) / 128, ((np.arange(128) - 64) / 64)[:, None]), 0.0, 1) * 0.6 + 0.4)[..., None]
    img.pixels.foreach_set(px.ravel())
    lidm = wg.new_material("sewn_lid", (0.5, 0.5, 0.54), 0.55, 0.0, img)
    for i, eye in enumerate((lm["eye_l"], lm["eye_r"])):
        c = Vector((eye.x, -0.150, eye.z + 0.003))
        bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=10, radius=1.0, location=c)
        o = bpy.context.active_object
        o.scale = (0.0215, 0.011, 0.0135)
        bpy.ops.object.transform_apply(scale=True)
        uvl = o.data.uv_layers.new(name="UVMap")
        for loop in o.data.loops:
            v = o.data.vertices[loop.vertex_index].co - Vector((0, 0, 0))
            uvl.data[loop.index].uv = (0.5 + v.x / 0.043, 0.5 + v.z / 0.027)
        o.name = f"sewn_lid_{i}"
        o.data.materials.append(lidm)
        bpy.ops.object.shade_smooth()
        wg.rigid_part(human, rig, o, "head")
    bake_clips(rig, [(m, f, lambda ph, m=m: listener_pose(m, ph), True) for m, f in (("idle", 48), ("walk", 24), ("run", 14), ("search", 96), ("gape", 24))])
    return human, rig


# --------------------------------------------------------------------------- mannequin

def mannequin_poses():
    def base():
        p = stand()
        p["upperarm_l"] = (0, 0, 14)
        p["upperarm_r"] = (0, 0, -14)
        p["lowerarm_l"] = (-30, 0, 0)
        p["lowerarm_r"] = (-30, 0, 0)
        return p

    poses = []
    p = base()                                                # 0: stiff, head lolled, elbows bent the wrong way
    p["lowerarm_l"] = (16, 0, 0)
    p["lowerarm_r"] = (16, 0, 0)
    p["neck_01"] = (-12, 0, 8)
    p["head"] = (-24, 0, 26)
    hand_curl(p, "l", -10)
    hand_curl(p, "r", 30)
    poses.append(p)
    p = base()
    p["upperarm_r"] = (0, 0, 168)                             # 1: one arm straight up, head hanging on its chest
    p["lowerarm_r"] = (0, 0, 0)
    p["lowerarm_l"] = (14, 0, 0)
    p["neck_01"] = (-20, 0, 0)
    p["head"] = (-34, 0, -10)
    hand_curl(p, "r", -14)
    poses.append(p)
    p = base()
    p["neck_01"] = (0, 0, 22)                                 # 2: head tipped on its shoulder, arms a little out
    p["head"] = (0, 0, 46)
    p["upperarm_l"] = (0, 0, 55)
    p["upperarm_r"] = (0, 0, -55)
    p["lowerarm_l"] = (18, 0, 0)
    poses.append(p)
    p = base()                                                # 3: reaching, long fingers spread, head tilted
    for sd, sg in (("l", 1), ("r", -1)):
        p[f"upperarm_{sd}"] = (84, 0, 8 * sg)
        p[f"lowerarm_{sd}"] = (-22, 0, 0)
        p[f"hand_{sd}"] = (0, 0, 0)
        hand_curl(p, sd, -14)
    add(p, "spine_03", -8)
    add(p, "head", -10, 0, 28)
    poses.append(p)
    p = base()                                                # 4: crouched, hands on its knees
    p["thigh_l"] = (88, 0, 10)
    p["thigh_r"] = (88, 0, -10)
    p["calf_l"] = (-135, 0, 0)
    p["calf_r"] = (-135, 0, 0)
    p["foot_l"] = (50, 0, 0)
    p["foot_r"] = (50, 0, 0)
    add(p, "spine_01", -12)
    add(p, "spine_02", -14)
    add(p, "spine_03", -10)
    p["upperarm_l"] = (60, 0, 10)
    p["upperarm_r"] = (60, 0, -10)
    p["lowerarm_l"] = (10, 0, 0)
    p["lowerarm_r"] = (10, 0, 0)
    p["head"] = (24, 0, 16)                                   # looking up at you
    p["pelvis_loc"] = (0, -hip_drop(88, 135) - 0.03, 0.0)
    poses.append(p)
    p = base()                                                # 5: its back to you, head turned all the way round to look
    p["pelvis"] = (0, 180, 0)
    p["neck_01"] = (0, 85, 0)
    p["head"] = (0, 95, 0)
    p["upperarm_l"] = (20, 0, 8)
    p["upperarm_r"] = (20, 0, -8)
    poses.append(p)
    return poses


def skin_like(human, rig, obj):
    """Skin a mesh that lies on the body with the bone weights of the nearest body vertex, so it bends with it."""
    hv = wg.world_verts(human)
    ov = wg.world_verts(obj)
    names = {g.index: g.name for g in human.vertex_groups}
    groups = {}
    for i, p in enumerate(ov):
        j = int(np.argmin(((hv - p) ** 2).sum(axis=1)))
        for ge in human.data.vertices[j].groups:
            nm = names[ge.group]
            if ge.weight > 0 and nm in rig.data.bones:
                groups.setdefault(nm, obj.vertex_groups.get(nm) or obj.vertex_groups.new(name=nm)).add([i], ge.weight, "REPLACE")
    obj.parent = rig
    obj.matrix_parent_inverse = rig.matrix_world.inverted()
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = rig
    return obj


def stroke(p0, p1, n=24, wobble=0.0, rng=None):
    out = []
    for i in range(n + 1):
        t = i / n
        x, z = p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t
        if wobble and rng is not None:
            x += rng.normal(0, wobble)
            z += rng.normal(0, wobble)
        out.append((x, z))
    return out


def cracks2d(a, seed, count, steps, color, width, branch=0.12):
    """Jagged hairline cracks drawn straight on the texture (random walks that sometimes fork)."""
    h, w = a.shape[:2]
    rng = np.random.default_rng(seed)
    todo = [(rng.random() * w, rng.random() * h, rng.random() * TAU, steps) for _ in range(count)]
    while todo:
        x, y, ang, n = todo.pop()
        pts = []
        for _ in range(n):
            ang += rng.normal(0, 0.45)
            x, y = x + 3.0 * math.cos(ang), y + 3.0 * math.sin(ang)
            pts.append((x / w, y / h))
            if rng.random() < branch / 6 and n > 8:
                todo.append((x, y, ang + rng.choice((-1, 1)) * rng.uniform(0.6, 1.2), n // 2))
        pts = [pt for pt in pts if 0 <= pt[0] < 1 and 0 <= pt[1] < 1]
        if pts:
            wg.draw_dots(a, np.array(pts), width, color, 0.9)


def eye_texture():
    """A wet, bloodshot human eye; the iris faces -y (planar UVs from the front)."""
    n = 256
    img = bpy.data.images.new("hole_eye", n, n)
    yy, xx = np.mgrid[0:n, 0:n]
    r = np.hypot(xx - n / 2, yy - n / 2) / (n / 2)
    px = np.zeros((n, n, 4), dtype=np.float32)
    px[..., :3] = np.array([0.82, 0.76, 0.62]) * (0.9 + 0.15 * wg.noise(n, n, 61, 8, 3))[..., None]
    px[..., 3] = 1
    rng = np.random.default_rng(62)
    for _ in range(34):                                       # red veins crawling in from the edge
        ang = rng.random() * TAU
        rr = 1.0
        pts = []
        while rr > 0.32:
            ang += rng.normal(0, 0.25)
            rr -= rng.uniform(0.01, 0.03)
            pts.append((0.5 + 0.5 * rr * math.cos(ang), 0.5 + 0.5 * rr * math.sin(ang)))
        wg.draw_dots(px, np.array(pts), rng.uniform(0.8, 1.8), (0.55, 0.04, 0.03), 0.85)
    px[..., :3] *= (1 - 0.45 * np.clip((r - 0.55) / 0.45, 0, 1))[..., None]   # sore red rim
    px[..., 0] += 0.12 * np.clip((r - 0.55) / 0.45, 0, 1)
    iris = r < 0.30
    ring = wg.noise(n, n, 63, 24, 2)
    px[iris, :3] = (np.array([0.30, 0.26, 0.16]) * (0.6 + 0.8 * ring[iris])[:, None])
    px[r < 0.13, :3] = 0.01                                   # wide pupil
    img.pixels.foreach_set(px.ravel())
    return img


def build_mannequin():
    mh.clear_scene()
    human, rig = mh.make_human(
        mh.macro(gender=0.15, age=0.5, muscle=0.0, weight=0.0, proportions=0.6, height=0.7),
        skin="young_caucasian_female",
        assets=[("clothes", "toigo_shift_dress")],
    )
    wg.bake_shape_keys(human)
    # too tall and too thin: a long neck, long arms and long hands
    wg.no_scale_inherit(rig, ["head", "foot_l", "foot_r"])
    wg.reshape(human, rig, {
        "neck_01": (1.0, 1.3, 1.0),
        "upperarm_l": (1.0, 1.1, 1.0), "upperarm_r": (1.0, 1.1, 1.0),
        "lowerarm_l": (1.0, 1.2, 1.0), "lowerarm_r": (1.0, 1.2, 1.0),
        "hand_l": (1.0, 1.3, 1.0), "hand_r": (1.0, 1.3, 1.0),
    })
    lm = landmarks(human)
    lb = rig.data.bones
    LEGS["thigh"] = (lb["thigh_l"].tail_local - lb["thigh_l"].head_local).length
    LEGS["calf"] = (lb["calf_l"].tail_local - lb["calf_l"].head_local).length
    # smooth featureless egg head: project the head vertices onto an ellipsoid
    ws = wg.world_verts(human)
    top = ws[:, 2].max()
    chin = lm["chin"].z
    cz = (top + chin - 0.03) / 2
    c = np.array([0.0, lm["head"].y + 0.005, cz])
    rad = np.array([0.083, 0.098, (top - chin + 0.03) / 2 + 0.004])
    d = ws - c
    r = np.sqrt(((d / rad) ** 2).sum(axis=1))
    k = wg.smooth(chin - 0.10, chin - 0.03, ws[:, 2])
    proj = c + d / np.maximum(r, 1e-6)[:, None]
    # the neck below the head stays; the head is only pulled out to the egg where the egg is wider
    ws2 = ws + (proj - ws) * k[:, None]
    wg.set_world_verts(human, ws2)
    # shade the egg with the ellipsoid normal so folded eyelid and lip triangles leave no seams
    me = human.data
    vn = np.empty(len(me.vertices) * 3)
    me.vertex_normals.foreach_get("vector", vn)
    vn = vn.reshape(-1, 3)
    ng = d / rad ** 2
    ng /= np.maximum(np.linalg.norm(ng, axis=1, keepdims=True), 1e-9)
    kn = wg.smooth(chin - 0.04, chin + 0.0, ws[:, 2])[:, None]
    nn = vn * (1 - kn) + ng * kn
    nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9)
    me.normals_split_custom_set_from_vertices([tuple(v) for v in nn])

    # --- a broken hole in the face: the plastic shell is smashed in over one eye, and something wet looks out
    egg = (k > 0.9) & (d[:, 1] < 0)
    xh, zh = lm["eye_r"].x * 0.95, lm["eye_r"].z - 0.006

    def hole_q(x, z):
        qx, qz = (x - xh) / 0.024, (z - zh) / 0.031
        phi = np.arctan2(qz, qx)
        return np.hypot(qx, qz), 1 + 0.2 * np.sin(5 * phi + 1.0) + 0.12 * np.sin(11 * phi + 2.0) + 0.07 * np.sin(17 * phi)

    q, edge = hole_q(ws2[:, 0], ws2[:, 2])
    hole = egg & (q < edge)
    y_s = float(ws2[np.nonzero(egg & (q < 0.3))[0], 1].min())
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(hole[v.index] for v in f.verts)], context="FACES_ONLY")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(me)
    bm.free()
    me.update()

    # wet flesh just under the shell, seen through the hole
    bpy.ops.mesh.primitive_uv_sphere_add(segments=40, ring_count=24, radius=1.0, location=tuple(c))
    fl = bpy.context.active_object
    fl.scale = tuple(rad * 0.92)
    bpy.ops.object.transform_apply(scale=True)
    bm = bmesh.new()
    bm.from_mesh(fl.data)
    keep = lambda v: v.co.z + c[2] > zh - 0.06 and v.co.y + c[1] < c[1] + 0.01 and abs(v.co.x + c[0] - xh) < 0.06  # noqa: E731
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not keep(v)], context="VERTS")
    bm.to_mesh(fl.data)
    bm.free()
    fimg = bpy.data.images.new("head_flesh", 256, 256)
    fp = np.ones((256, 256, 4), dtype=np.float32)
    fn = wg.noise(256, 256, 64, 10, 4)
    fp[..., :3] = np.array([0.26, 0.03, 0.035]) * (0.35 + 0.9 * fn)[..., None]
    fimg.pixels.foreach_set(fp.ravel())
    fl.name = "head_flesh"
    fl.data.materials.append(wg.new_material("head_flesh", (1, 1, 1), 0.2, 0.0, fimg))
    bpy.ops.object.shade_smooth()
    wg.rigid_part(human, rig, fl, "head")

    # a real eye in the flesh, bulging a little out of the hole
    er = 0.012
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=14, radius=er, location=(xh, y_s + 0.009, zh + 0.002))
    eye = bpy.context.active_object
    uvl = eye.data.uv_layers.active or eye.data.uv_layers.new(name="UVMap")
    for loop in eye.data.loops:
        v = eye.data.vertices[loop.vertex_index].co
        uvl.data[loop.index].uv = (0.5 + v.x / (2 * er), 0.5 + v.z / (2 * er))
    eye.name = "hole_eye"
    eye.data.materials.append(wg.new_material("hole_eye", (1, 1, 1), 0.08, 0.0, eye_texture()))
    bpy.ops.object.shade_smooth()
    wg.rigid_part(human, rig, eye, "head")

    # the face decal: a thin cut-out skin on the egg with the cracks, the blood, a marker eye and a stitched grin
    X0, X1, Z0, Z1 = -0.08, 0.08, chin + 0.004, zh + 0.075
    DW = 512
    DH = int(DW * (Z1 - Z0) / (X1 - X0))
    uvz = lambda x, z: ((x - X0) / (X1 - X0), (z - Z0) / (Z1 - Z0))  # noqa: E731
    px = np.zeros((DH, DW, 4), dtype=np.float32)
    rng = np.random.default_rng(90)

    def paint(pts, radius, color, alpha=1.0):
        for x, z in pts:
            u, v = uvz(x, z)
            cx, cy = u * DW, v * DH
            x0, x1 = int(max(0, cx - radius - 1)), int(min(DW, cx + radius + 2))
            y0, y1 = int(max(0, cy - radius - 1)), int(min(DH, cy + radius + 2))
            if x1 <= x0 or y1 <= y0:
                continue
            yy, xx = np.mgrid[y0:y1, x0:x1]
            kk = np.clip(radius + 0.5 - np.hypot(xx - cx, yy - cy), 0, 1) * alpha
            px[y0:y1, x0:x1, :3] = px[y0:y1, x0:x1, :3] * (1 - kk[..., None]) + np.array(color) * kk[..., None]
            px[y0:y1, x0:x1, 3] = np.maximum(px[y0:y1, x0:x1, 3], kk)

    def walk(x, z, ang, n, step, turn):
        out = [(x, z)]
        for _ in range(n):
            ang += rng.normal(0, turn)
            x, z = x + step * math.cos(ang), z + step * math.sin(ang)
            out.append((x, z))
        return out, ang

    def drip(x, z, length, w0, w1, color):
        n = max(2, int(length / 0.0006))
        for i in range(n):
            t = i / n
            paint([(x + rng.normal(0, 0.00015) + 0.002 * math.sin(t * 7), z - length * t)], w0 + (w1 - w0) * t, color)
        paint([(x + 0.002 * math.sin(7), z - length)], w1 * 1.8, color)

    for i in range(10):                                         # cracks running out of the hole, some forking
        a0 = i / 10 * TAU + rng.normal(0, 0.25)
        pts, ang = walk(xh + 0.026 * math.cos(a0), zh + 0.034 * math.sin(a0), a0, int(rng.integers(36, 120)), 0.0005, 0.25)
        paint(pts, 1.3, (0.06, 0.045, 0.035))
        if rng.random() < 0.6:
            mid = pts[len(pts) // 2]
            fork, _ = walk(mid[0], mid[1], ang + rng.choice((-1, 1)) * 0.9, int(rng.integers(18, 48)), 0.0005, 0.28)
            paint(fork, 1.0, (0.06, 0.045, 0.035))
    ex, ez = lm["eye_l"].x * 0.95, lm["eye_l"].z - 0.004       # a crude eye in black marker, running
    for lp in range(2):
        ts = np.linspace(0, TAU * 1.15, 240) + lp * 0.7
        paint([(ex + (0.012 + rng.normal(0, 0.0005)) * math.cos(t), ez + (0.0095 + rng.normal(0, 0.0005)) * math.sin(t)) for t in ts],
              1.7, (0.015, 0.015, 0.015))
    paint([(ex, ez)], 13, (0.01, 0.01, 0.01))
    for dx, ln in ((-0.005, 0.045), (0.002, 0.075), (0.007, 0.03)):
        drip(ex + dx, ez - 0.009, ln, 1.6, 0.9, (0.015, 0.015, 0.015))
    mz = lm["mouth_z"] + 0.004                                  # a wide grin smeared on with a finger, stitched shut
    grin = [(x, mz + 0.017 * (x / 0.046) ** 2 + rng.normal(0, 0.0003)) for x in np.linspace(-0.046, 0.046, 160)]
    paint(grin, 2.6, (0.24, 0.025, 0.02))
    for x in np.linspace(-0.038, 0.038, 9):
        z0 = mz + 0.017 * (x / 0.046) ** 2
        paint(stroke((x - 0.0012, z0 + 0.0075), (x + 0.0012, z0 - 0.0075), 30), 1.1, (0.02, 0.015, 0.015))
    for dx, ln in ((-0.008, 0.06), (-0.001, Z1), (0.009, 0.04)):  # blood running out of the hole, down the cheek
        drip(xh + dx, zh - 0.03, min(ln, zh - 0.03 - Z0 - 0.002), 2.8, 1.3, (0.26, 0.02, 0.02))
    # the hole itself: see-through, with a pale broken edge of plastic around it
    yy, xx = np.mgrid[0:DH, 0:DW]
    gx, gz = X0 + (xx + 0.5) / DW * (X1 - X0), Z0 + (yy + 0.5) / DH * (Z1 - Z0)
    gq, ge = hole_q(gx, gz)
    rim = (gq >= ge * 0.93) & (gq < ge * 1.0)
    px[rim, :3] = np.array([0.86, 0.83, 0.75]) * (0.85 + 0.2 * rng.random((int(rim.sum()), 1)))
    px[rim, 3] = 1
    blood_lip = (gq >= ge * 0.93) & (gq < ge * 0.97) & (gz < zh - 0.012)
    px[blood_lip, :3] = (0.22, 0.02, 0.02)
    px[gq < ge * 0.93, 3] = 0
    dimg = bpy.data.images.new("face_decal", DW, DH, alpha=True)
    dimg.pixels.foreach_set(px.ravel())

    G = 72
    verts, uvs, idx = [], [], {}
    for j in range(G + 1):
        for i in range(G + 1):
            x, z = X0 + (X1 - X0) * i / G, Z0 + (Z1 - Z0) * j / G
            t = 1 - (x / rad[0]) ** 2 - ((z - cz) / rad[2]) ** 2
            if t < 0.04:
                continue
            p = c + (np.array([x, c[1] - rad[1] * math.sqrt(t), z]) - c) * 1.004
            idx[(i, j)] = len(verts)
            verts.append(tuple(p))
            uvs.append(uvz(x, z))
    faces = [(idx[(i, j)], idx[(i + 1, j)], idx[(i + 1, j + 1)], idx[(i, j + 1)])
             for j in range(G) for i in range(G) if all(key in idx for key in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)))]
    dm = bpy.data.meshes.new("face_decal")
    dm.from_pydata(verts, [], faces)
    dm.update()
    duv = dm.uv_layers.new(name="UVMap")
    for loop in dm.loops:
        duv.data[loop.index].uv = uvs[loop.vertex_index]
    decal = bpy.data.objects.new("face_decal", dm)
    bpy.context.collection.objects.link(decal)
    dmat = wg.new_material("face_decal", (1, 1, 1), 0.38, 0.0, dimg)
    tex = next(n for n in dmat.node_tree.nodes if n.type == "TEX_IMAGE")
    dmat.node_tree.links.new(tex.outputs["Alpha"], dmat.node_tree.nodes["Principled BSDF"].inputs["Alpha"])
    dm.materials.append(dmat)
    for poly in dm.polygons:
        poly.use_smooth = True
    skin_like(human, rig, decal)

    skin = wg.body_image(human)
    a = wg.pixels(skin)
    h, w = a.shape[:2]
    sc = w / 1024
    # old yellowed plastic, grimy, stained and cracked
    a[..., :3] = np.array([0.74, 0.70, 0.60]) * (0.94 + 0.1 * wg.noise(h, w, 77, 12, 3))[..., None]
    a[..., :3] *= (0.72 + 0.28 * wg.noise(h, w, 78, 4, 4))[..., None]
    wg.put_pixels(skin, a)
    stains(skin, 80, 90, (0.30, 0.25, 0.18), 15 * sc, 70 * sc, 0.45)
    stains(skin, 81, 16, (0.24, 0.03, 0.03), 8 * sc, 30 * sc, 0.6)
    a = wg.pixels(skin)
    cracks2d(a, 83, 46, 36, (0.10, 0.085, 0.07), 1.1 * sc)
    # dark joint seams: a thin band around the limb at each joint
    wsn = wg.world_verts(human)
    for bone, axis_from in (("neck_01", None), ("upperarm_l", None), ("upperarm_r", None), ("lowerarm_l", None), ("lowerarm_r", None),
                            ("hand_l", None), ("hand_r", None), ("thigh_l", None), ("thigh_r", None), ("calf_l", None),
                            ("calf_r", None), ("foot_l", None), ("foot_r", None)):
        b = rig.data.bones[bone]
        axis = (b.tail_local - b.head_local).normalized()
        rel = wsn - np.array(b.head_local)
        along = rel @ np.array(axis)
        perp = np.linalg.norm(rel - np.outer(along, np.array(axis)), axis=1)
        sel = (np.abs(along) < 0.004) & (perp < 0.12)
        idx = np.nonzero(sel)[0]
        if len(idx):
            uv = wg.uv_of_vertices(human, idx)
            wg.draw_dots(a, uv, 3.2, (0.04, 0.035, 0.03), 1.0)
    wg.put_pixels(skin, a)
    for m in human.data.materials:
        bs = m.node_tree.nodes.get("Principled BSDF")
        if bs:
            bs.inputs["Roughness"].default_value = 0.38
    dress = image_of_object(obj_named(human, "dress"))
    tint(dress, (0.95, 1.0, 1.05), (0.04, 0.04, 0.04), 0.55, 55)
    stains(dress, 56, 90, (0.10, 0.08, 0.06), 25, 120, 0.6)
    stains(dress, 57, 18, (0.22, 0.03, 0.03), 15, 70, 0.7)
    bake_clips(rig, [(f"pose{i}", 2, lambda ph, pp=pose: pp, False) for i, pose in enumerate(mannequin_poses())])
    return human, rig


BUILDERS = {"clerk": build_clerk, "listener": build_listener, "mannequin": build_mannequin}


def main():
    names = mh.args() or list(BUILDERS)
    for n in names:
        human, rig = BUILDERS[n]()
        if os.environ.get("WG_NO_EXPORT"):
            continue
        mh.export_glb(human, rig, f"{OUT}/{n}.glb")


main()
