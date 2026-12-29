"""
Figures for the door scares (src/story/scares/*), made with MPFB. One GLB per figure in public/models/scares/.

    tools/blender/run-mpfb.sh tools/blender/make_scares.py                 # all
    tools/blender/run-mpfb.sh tools/blender/make_scares.py woman hanging   # some

Figures: woman (StallBurst), hanging (HangingBody), faller (BodyFall), crawler (CeilingCrawler), tall (CornerFigure).
Assets are CC0 only (long01, toigo_* dresses, male_worksuit01, shoes, zombie skins).
"""
import math
import os

import bpy
import numpy as np
from mathutils import Vector

import mpfb_common as mh
import ws_geo as geo
import ws_lib as ws

OUT = "public/models/scares"
L, R = "_l", "_r"


def finish(human, rig, name: str, tex: int = 1024) -> None:
    for o in mh.objects_of(human):
        if o.data.shape_keys:  # MPFB leaves its macro targets as morphs: bake them in (they would triple the file)
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
    print("TRIS", name, ws.tri_count())
    mh.export_glb(human, rig, f"{OUT}/{name}.glb", max_texture=tex)


def both(spec: dict, name: str, value) -> None:
    """Set the same pose on the _l bone and a mirrored one on _r (x of aim and Y/Z rotations flip)."""
    spec[name + L] = value
    if value[0] == "aim":
        v = value[1]
        spec[name + R] = ("aim", (-v[0], v[1], v[2])) + tuple(-x for x in value[2:])
    else:
        x, y, z = value
        spec[name + R] = (x, -y, -z)


def curl(spec: dict, amount: float, spread: float = 0.0) -> None:
    """Curl every finger (positive = toward the palm); the fingers point down the hand in rest pose."""
    for side in (L, R):
        for f in ("index", "middle", "ring", "pinky"):
            spec[f"{f}_01{side}"] = (amount * 0.6, 0, 0)
            spec[f"{f}_02{side}"] = (amount, 0, 0)
            spec[f"{f}_03{side}"] = (amount * 0.7, 0, 0)


# ------------------------------------------------------------------ pale woman

def add_fringe(rig, human, gap: int = -1, seed: int = 4):
    """Wet black strands hanging from the hairline over the face. gap=-1: the character's right eye stays visible."""
    hb = rig.data.bones["head"]
    h0, h1 = hb.head_local, hb.tail_local
    ln = (h1 - h0).length
    cz = h0.z + ln * 0.5
    cy = h0.y - ln * 0.06
    rng = np.random.default_rng(seed)
    strands = []
    n = 46
    for i in range(n):
        a = math.radians(-78 + 156 * i / (n - 1)) + rng.uniform(-0.03, 0.03)
        r = ln * 0.36 * (1 + rng.uniform(0, 0.08))
        top = h0.z + ln * 0.86
        c = gap * math.radians(18)
        eye_gap = c - math.radians(8) < a < c + math.radians(8)
        bot = top - rng.uniform(0.3, 0.5) if not eye_gap else cz + ln * 0.2
        pts = []
        for j in range(7):
            u = j / 6
            z = top + (bot - top) * u
            rr = r * (1.0 + 0.08 * math.sin(u * math.pi)) + 0.01 * u
            pts.append((math.sin(a) * rr, cy - math.cos(a) * rr, z))
        strands.append((pts, 0.035 + rng.uniform(0, 0.015)))
        if eye_gap:  # a second, short lock below the eye so it shows as a slit
            top2 = cz - ln * 0.04
            bot2 = top2 - rng.uniform(0.25, 0.4)
            pts2 = [(math.sin(a) * r, cy - math.cos(a) * r, top2 + (bot2 - top2) * (j / 6)) for j in range(7)]
            strands.append((pts2, 0.04))
    geo.add_ribbons(rig, "head", strands, geo.dark_material("Human.hairfringe"))

def make_woman():
    mh.clear_scene()
    human, rig = mh.make_human(
        mh.macro(gender=0.05, age=0.45, muscle=0.15, weight=0.22, proportions=0.5, height=0.62,
                 asian=0.2, caucasian=0.7, african=0.1),
        skin="sohh_female_zombie_skin",
        assets=[("eyes", "high-poly"), ("hair", "long01"), ("clothes", "toigo_camisole_dress_with_full_skirt")])
    body = human
    m, img = ws.mat_image(body)
    ws.tint(img, mul=(0.95, 1.02, 1.08), add=(0.14, 0.14, 0.16))
    ws.blotches(img, 1, 40, (0.2, 0.17, 0.22), alpha=(0.15, 0.4), radius=(0.01, 0.05))
    ws.set_roughness(m, 0.5)
    eye = ws.find_obj(human, "high-poly")
    if eye:
        em, eimg = ws.mat_image(eye)
        if eimg:
            ws.tint(eimg, mul=(1, 0.75, 0.75), px=256)
            ws.blotches(eimg, 3, 50, (0.6, 0.05, 0.05), alpha=(0.3, 0.7), radius=(0.01, 0.05), px=256)
    hair = ws.find_obj(human, "long01")
    if hair:
        hm, himg = ws.mat_image(hair)
        if himg:
            ws.tint(himg, mul=(0.1, 0.1, 0.11), px=512)
        ws.set_roughness(hm, 0.25)
    dress = ws.find_obj(human, "dress")
    if dress:
        dm, dimg = ws.mat_image(dress)
        if dimg:
            ws.small(dimg, 1024)
            a = ws.get_px(dimg)
            rng = np.random.default_rng(2)
            a[..., :3] = (np.array([0.80, 0.79, 0.74], np.float32) * (0.88 + 0.12 * rng.random(a.shape[:2] + (1,)))).astype(np.float32)
            ws.set_px(dimg, a)
            ws.blotches(dimg, 5, 90, (0.34, 0.29, 0.22), alpha=(0.08, 0.25), radius=(0.02, 0.09))
            ws.blotches(dimg, 6, 16, (0.30, 0.04, 0.05), alpha=(0.15, 0.35), radius=(0.02, 0.06))
        ws.set_roughness(dm, 0.95)
        # Make it a gown: stretch everything below the waist down to the ankles.
        waist = rig.data.bones["pelvis"].head_local.z
        hem = min(v.co.z for v in dress.data.vertices)
        k = (waist - 0.1) / (waist - hem)
        for v in dress.data.vertices:
            if v.co.z < waist:
                v.co.z = waist - (waist - v.co.z) * k
    add_fringe(rig, human, gap=-1)

    stand = {
        "spine_01": (6, 0, 0), "spine_02": (8, 0, 0), "spine_03": (8, 0, 4),
        "neck_01": (14, 0, 0), "head": (14, 18, -8),
    }
    both(stand, "upperarm", ("aim", (0.18, -0.15, -1)))
    both(stand, "lowerarm", ("aim", (0.12, -0.55, -0.85)))
    both(stand, "hand", ("aim", (0.12, -0.5, -0.85)))
    curl(stand, 40)
    stand["spine_03"] = (8, 0, 4)

    lunge = dict(stand)
    lunge.update({
        "spine_01": (14, 0, 0), "spine_02": (16, 0, 0), "spine_03": (18, 0, -6),
        "neck_01": (6, 0, 0), "head": (-8, -14, 14),
        "loc:pelvis": (0, -0.1, -0.05),
    })
    both(lunge, "upperarm", ("aim", (0.28, -1, 0.45)))
    both(lunge, "lowerarm", ("aim", (0.16, -1, 0.55)))
    both(lunge, "hand", ("aim", (0.1, -1, 0.55)))
    curl(lunge, -25)
    mh.add_action  # noqa: B018  (kept: the common helper is not used, ws.make_action bakes quaternions)
    ws.make_action(rig, "stand", [(1, stand), (24, dict(stand, head=(16, 14, -10))), (48, stand)])
    ws.make_action(rig, "lunge", [(1, stand), (5, lunge), (9, lunge)])
    finish(human, rig, "pale_woman")


def man(skin, macro, assets, shirt_mul=(1, 1, 1), skin_mul=(0.9, 0.95, 1.0), skin_add=(0.06, 0.06, 0.07),
        eye_black=False, stain=True, seed=1, desat=0.0, cloth_grime=0.0):
    mh.clear_scene()
    human, rig = mh.make_human(macro, skin=skin, assets=[("eyes", "high-poly")] + assets)
    m, img = ws.mat_image(human)
    ws.tint(img, mul=skin_mul, add=skin_add)
    if desat:
        ws.desat(img, desat)
    if stain:
        ws.blotches(img, seed, 40, (0.16, 0.15, 0.17), alpha=(0.15, 0.4), radius=(0.01, 0.05))
    ws.set_roughness(m, 0.6)
    eye = ws.find_obj(human, "high-poly")
    if eye:
        _, eimg = ws.mat_image(eye)
        if eimg:
            if eye_black:
                ws.tint(eimg, mul=(0.03, 0.03, 0.03), px=256)
            else:
                ws.tint(eimg, mul=(1, 0.8, 0.8), px=256)
                ws.blotches(eimg, 3, 40, (0.55, 0.05, 0.05), alpha=(0.3, 0.7), radius=(0.01, 0.05), px=256)
    for o in mh.objects_of(human):
        if o is human or "high-poly" in o.name or o.type != "MESH":
            continue
        om, oimg = ws.mat_image(o) if o.data.materials else (None, None)
        if oimg is None:
            continue
        if any(k in o.name.lower() for k in ("short", "hair")):
            ws.tint(oimg, mul=(0.22, 0.2, 0.2), px=512)
            continue
        if any(k in o.name.lower() for k in ("suit", "shirt", "pants", "shoe", "boot")):
            ws.tint(oimg, mul=shirt_mul, px=1024)
            if cloth_grime and "shoe" not in o.name.lower():
                ws.desat(oimg, 0.5)
                ws.grime(oimg, seed + 5, cloth_grime)
            if "shoe" not in o.name.lower():
                ws.blotches(oimg, seed + 9, 40, (0.12, 0.1, 0.08), alpha=(0.2, 0.5), radius=(0.01, 0.07))
                ws.blotches(oimg, seed + 10, 8, (0.22, 0.02, 0.03), alpha=(0.4, 0.8), radius=(0.01, 0.04))
            ws.set_roughness(om, 0.95)
    return human, rig


def starve(human, rig) -> None:
    """Ribs standing out on the chest and a hollow belly, as geometry (the lighting does the rest)."""
    geo.bake_shape_keys(human)
    z_top = rig.data.bones["spine_03"].tail_local.z  # base of the neck
    z_rib0 = z_top - 0.27
    for v in human.data.vertices:
        x, y, z = v.co
        if v.normal.y > -0.35 or abs(x) > 0.2:
            continue
        if z_rib0 < z < z_top - 0.03 and abs(x) > 0.012:
            fade = min(1.0, (0.2 - abs(x)) / 0.05) * min(1.0, (z - z_rib0) / 0.03)
            v.co.y += 0.013 * fade * math.sin((z - z_rib0) / 0.04 * 2 * math.pi) - 0.006 * fade
        elif z_rib0 - 0.17 < z <= z_rib0:
            v.co.y += 0.025 * min(1.0, (z - (z_rib0 - 0.17)) / 0.06) * min(1.0, (0.2 - abs(x)) / 0.06)


def long_fingers(spec: dict, s: float) -> None:
    for side in (L, R):
        for f in ("index", "middle", "ring", "pinky"):
            for i in (1, 2, 3):
                spec[f"scl:{f}_0{i}{side}"] = (1, s, 1)


def neck_stretch(spec: dict, s: float) -> None:
    """Longer neck: the neck bone is stretched, the head bone is counter-scaled so the head keeps its shape."""
    spec["scl:neck_01"] = (1, s, 1)
    spec["scl:head"] = (1, 1 / s, 1)


# ------------------------------------------------------------------ hanging man

def make_hanging():
    human, rig = man("bobby_03_grey_skinned_person",
                     mh.macro(gender=1.0, age=0.62, muscle=0.35, weight=0.45, height=0.5, caucasian=0.6, asian=0.2, african=0.2),
                     [("eyebrows", "eyebrow001"), ("hair", "short02"), ("clothes", "male_worksuit01"), ("clothes", "shoes02")],
                     shirt_mul=(0.42, 0.4, 0.34), seed=11)
    geo.stretch_neck(human, rig, 0.09)
    base = {"spine_02": (-4, 0, 0), "spine_03": (-6, 0, 0)}
    both(base, "upperarm", ("aim", (0.1, -0.1, -1)))
    both(base, "lowerarm", ("aim", (0.08, -0.2, -1)))
    both(base, "hand", ("aim", (0.08, -0.25, -1)))
    curl(base, 25)
    both(base, "thigh", ("aim", (0.04, 0, -1)))
    both(base, "calf", ("aim", (0.03, 0.02, -1)))
    both(base, "foot", ("aim", (0.0, -0.35, -1)))  # toes pointing at the floor
    both(base, "ball", ("aim", (0.0, -0.3, -1)))
    long_fingers(base, 1.1)

    def pose(head, sway=0.0):
        d = dict(base)
        d["neck_01"] = (22, 0, 8 * sway)
        d["head"] = head
        d["spine_01"] = (5 + 3 * sway, 0, 2 * sway)
        d["upperarm_l"] = ("aim", (0.1 + 0.08 * sway, -0.1, -1))
        d["upperarm_r"] = ("aim", (-0.1 + 0.08 * sway, -0.1 - 0.05 * sway, -1))
        return d
    ws.make_action(rig, "swing", [(1, pose((38, 24, -12), 0)), (24, pose((44, 30, -6), 1)), (48, pose((38, 24, -12), 0))])
    finish(human, rig, "hanging_man")


# ------------------------------------------------------------------ falling body

def make_faller():
    human, rig = man("bobby_03_grey_skinned_person",
                     mh.macro(gender=1.0, age=0.5, muscle=0.5, weight=0.5, height=0.55, caucasian=0.4, asian=0.3, african=0.3),
                     [("eyebrows", "eyebrow004"), ("hair", "short04"), ("clothes", "male_casualsuit03"), ("clothes", "shoes03")],
                     shirt_mul=(0.5, 0.42, 0.4), seed=21)

    def pose(pitch, arms, knee, head, loc_y=0.0):
        d = {"Root": (pitch, 0, 0), "head": head, "neck_01": (head[0] * 0.3, 0, head[2] * 0.4), "spine_03": (-pitch * 0.12, 0, 0)}
        d["loc:Root"] = (0, loc_y, 0)
        a = arms
        both(d, "upperarm", ("aim", (0.35 * a + 0.2, -0.2 - 0.6 * a, -1 + 1.9 * a)))
        both(d, "lowerarm", ("aim", (0.3 * a + 0.15, -0.3 - 0.4 * a, -1 + 1.2 * a)))
        both(d, "thigh", ("aim", (0.1, -0.3 * knee, -1)))
        both(d, "calf", ("aim", (0.1, 0.9 * knee, -1)))
        curl(d, 20)
        return d
    # frames at 24 fps: 1 standing slumped, then topples forward, lands face down and settles.
    ws.make_action(rig, "fall", [
        (1, pose(0, 0, 0, (-10, 0, 8))),
        (4, pose(10, 0.2, 0.15, (-20, 0, 14))),
        (7, pose(32, 0.55, 0.5, (-25, 10, 20))),
        (10, pose(62, 0.85, 0.7, (-10, 14, 22))),
        (12, pose(88, 1.0, 0.45, (25, 18, 25))),
        (14, pose(80, 1.0, 0.3, (28, 18, 25))),
        (16, pose(88, 1.0, 0.2, (32, 18, 25))),
        (22, pose(89, 1.0, 0.1, (32, 18, 25))),
    ])
    finish(human, rig, "fall_body")


# ------------------------------------------------------------------ ceiling crawler

def make_crawler():
    human, rig = man("reizibarrientos_white_walker_skin",
                     mh.macro(gender=1.0, age=0.75, muscle=0.0, weight=0.0, proportions=0.5, height=0.55, caucasian=0.8, asian=0.1, african=0.1),
                     [("clothes", "toigo_wool_pants")], shirt_mul=(0.35, 0.34, 0.32), skin_mul=(0.78, 0.8, 0.8),
                     skin_add=(0.0, 0.0, 0.0), eye_black=True, seed=31, desat=0.75, cloth_grime=0.4, stain=False)
    geo.stretch_neck(human, rig, 0.1)
    starve(human, rig)
    # Authored standing; the game lies it on the ceiling (rotation x = 90 degrees, so forward = down).
    # Arms and legs splayed up the 'wall', joints bent the wrong way.

    def pose(ph, look):
        s = math.sin(ph)
        d = {"spine_02": (-10, 0, 6 * s), "spine_03": (-8, 0, -6 * s)}
        d["loc:Root"] = (0, 0, 0)
        both(d, "upperarm", ("aim", (1, 0.3, 0.3 + 0.35 * s)))
        both(d, "lowerarm", ("aim", (0.5, -0.8 + 0.3 * s, 0.9)))   # elbow folds back on itself
        both(d, "hand", ("aim", (0.1, -1, 0.5)))
        both(d, "thigh", ("aim", (0.9, 0.3, -0.3 - 0.3 * s)))
        both(d, "calf", ("aim", (0.6, -0.4, -1 + 0.5 * s)))
        d["upperarm_r"] = ("aim", (-1, 0.3, 0.3 - 0.35 * s))
        d["thigh_r"] = ("aim", (-0.9, 0.3, -0.3 + 0.3 * s))
        d["lowerarm_r"] = ("aim", (-0.5, -0.8 - 0.3 * s, 0.9))
        d["calf_r"] = ("aim", (-0.6, -0.4, -1 - 0.5 * s))
        curl(d, -30)
        long_fingers(d, 1.5)
        d["neck_01"] = (-20 - 40 * look, 0, 20 * look)
        d["head"] = (-50 * look, 0, 70 * look)
        return d
    ws.make_action(rig, "scuttle", [(1, pose(0, 0)), (4, pose(1.57, 0)), (7, pose(3.14, 0)), (10, pose(4.71, 0)), (13, pose(6.28, 0))])
    ws.make_action(rig, "look", [(1, pose(0.5, 1))])
    finish(human, rig, "ceiling_crawler")


# ------------------------------------------------------------------ tall corner figure

def make_tall():
    human, rig = man("reizibarrientos_white_walker_skin",
                     mh.macro(gender=0.7, age=0.8, muscle=0.0, weight=0.0, proportions=0.5, height=0.8, caucasian=0.8, asian=0.1, african=0.1),
                     [("clothes", "male_elegantsuit01"), ("clothes", "shoes02")], shirt_mul=(0.5, 0.48, 0.45),
                     skin_mul=(0.62, 0.64, 0.66), skin_add=(0.0, 0.0, 0.0), eye_black=True, seed=41, desat=0.6, cloth_grime=0.55)
    geo.stretch_neck(human, rig, 0.32)
    geo.big_eyes(human, 1.3)

    def pose(yaw, roll, pitch, tw=0.0):
        d = {"spine_03": (2, 0, 0)}
        d["neck_01"] = (pitch * 0.3, roll * 0.3, yaw * 0.45)
        d["head"] = (pitch * 0.7, roll * 0.7, yaw * 0.55)
        both(d, "upperarm", ("aim", (0.12 + 0.01 * tw, 0.0, -1)))
        both(d, "lowerarm", ("aim", (0.1, -0.12, -1)))
        both(d, "hand", ("aim", (0.1, -0.1, -1)))
        for s in (L, R):
            d["scl:upperarm" + s] = (1, 1.3, 1)
            d["scl:hand" + s] = (1, 1 / 1.3, 1)
        curl(d, 25)
        long_fingers(d, 1.5)
        return d
    ws.make_action(rig, "stand", [(1, pose(0, 0, 0)), (24, pose(0, 0, 1, 1)), (48, pose(0, 0, 0))])
    ws.make_action(rig, "turn", [(1, pose(0, 0, 0)), (9, pose(170, 0, -6)), (17, pose(176, 40, -8)), (20, pose(176, 44, -8))])
    finish(human, rig, "tall_figure")


FIGURES = {"woman": make_woman, "hanging": make_hanging, "faller": make_faller, "crawler": make_crawler, "tall": make_tall}

if __name__ == "__main__":
    names = mh.args() or list(FIGURES)
    for n in names:
        FIGURES[n]()
