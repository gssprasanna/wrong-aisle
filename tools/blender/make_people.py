"""
Mr. Anand (owner) and Ravi as rigged MPFB humans -> public/models/people/{owner,ravi}.glb

    tools/blender/run-mpfb.sh tools/blender/make_people.py owner|ravi|inspect [out_dir]

Animations are keyed in ARMATURE space (character's left is +x, the face looks along -y, z is up). `bake()` turns each
armature-space rotation into the bone's own local channels, so poses are written the way you picture them:
  rx: for a limb that hangs down, - swings it forward and + backward; for the spine and head, + leans forward.
  ry: arms: + moves the left arm inward (toward the body) and the right arm outward; - the reverse.
  rz: + turns the part to the character's left.
Rotations are degrees. Feet are kept on the floor by lowering or raising the pelvis (`ground=True`).
"""
import math
import os

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

import mpfb_common as mh

OUT = os.path.join(mh.ROOT, "public", "models", "people")
FPS = 24
ARM = 36  # degrees that bring the A-pose arm to hang beside the body (a little out)


# ----------------------------------------------------------------------------------------------- animation baking
def _q(rig, bone: str, euler_deg):
    """Single bone, parent not posed (kept for tests)."""
    r = rig.data.bones[bone].matrix_local.to_3x3()
    d = Euler([math.radians(a) for a in euler_deg], "XYZ").to_matrix()
    return (r.inverted() @ d @ r).to_quaternion()


def solve(rig, rots: dict) -> dict:
    """
    Local pose quaternions for armature-space rotations `rots` ({bone: euler degrees}). Each bone's rotation is
    applied about the armature axes on top of its parent's pose, so a bent elbow bends forward whatever the shoulder does.
    """
    acc = {}
    out = {}
    for b in rig.data.bones:
        dp = acc[b.parent.name] if b.parent else Matrix.Identity(3)
        e = Euler([math.radians(a) for a in rots.get(b.name, (0, 0, 0))], "XYZ").to_matrix()
        r = b.matrix_local.to_3x3()
        out[b.name] = (r.inverted() @ dp.inverted() @ e @ dp @ r).to_quaternion()
        acc[b.name] = e @ dp
    return out


def _loc(rig, bone: str, vec):
    return rig.data.bones[bone].matrix_local.to_3x3().inverted() @ Vector(vec)


def lowest_point(rig) -> float:
    """Lowest sole point (m) of both feet in the current pose, from ankle, ball and toe."""
    bpy.context.view_layer.update()
    low = 9.0
    for side in ("l", "r"):
        foot = rig.pose.bones[f"foot_{side}"]
        ball = rig.pose.bones[f"ball_{side}"]
        low = min(low, foot.head[2] - 0.062, foot.tail[2] - 0.004, ball.tail[2] - 0.004)
    return low


def bake(rig, name: str, length: int, step: int, fn, ground: bool = False, loop: bool = True) -> dict:
    """
    fn(t) -> (rots, moves): rots = {bone: (rx, ry, rz)}, moves = {bone: (x, y, z) metres}, t from 0 to 1 over the clip.
    Bones left out of a sample are at rest. With ground=True the pelvis height is solved per key so the lowest foot
    touches the floor. Returns stats for the report.
    """
    frames = list(range(0, length + 1, step))
    if frames[-1] != length:
        frames.append(length)
    samples = [fn(f / length) for f in frames]
    if loop:
        samples[-1] = samples[0]
    fingers = [b.name for b in rig.data.bones if b.name.split("_")[0] in ("index", "middle", "ring", "pinky", "thumb")]
    bones = set(fingers) | {b for r, m in samples for b in list(r) + list(m)} | ({"pelvis"} if ground else set())
    for pb in rig.pose.bones:
        pb.rotation_mode = "QUATERNION"
    rig.animation_data_create()
    rig.animation_data.action = None

    def apply(rots, moves, lift=0.0):
        qs = solve(rig, rots)
        for b in bones:
            pb = rig.pose.bones[b]
            pb.rotation_quaternion = qs[b]
            if b in fingers:  # relaxed, slightly curled hand (local x is the curl axis)
                k = {"01": 14, "02": 24, "03": 18}[b.split("_")[1]] * (0.4 if b.startswith("thumb") else 1.0)
                pb.rotation_quaternion = Euler((math.radians(k), 0, 0), "XYZ").to_quaternion()
            m = list(moves.get(b, (0, 0, 0)))
            if b == "pelvis":
                m[2] += lift
            pb.location = _loc(rig, b, m)

    lifts = []
    for rots, moves in samples:
        if ground:
            apply(rots, moves)
            lifts.append(-lowest_point(rig))
        else:
            lifts.append(0.0)
    if ground and loop:
        lifts[-1] = lifts[0]
    act = bpy.data.actions.new(name)
    rig.animation_data.action = act
    for f, (rots, moves), lift in zip(frames, samples, lifts):
        apply(rots, moves, lift)
        for b in bones:
            pb = rig.pose.bones[b]
            pb.keyframe_insert("rotation_quaternion", frame=f)
            pb.keyframe_insert("location", frame=f)
    # stats: how fast the planted foot moves backwards (the speed the clip walks at, m/s)
    stats = {}
    if ground:
        speeds = []
        for side in ("l", "r"):
            pts = []
            for f in frames:
                bpy.context.scene.frame_set(f)
                bpy.context.view_layer.update()
                foot = rig.pose.bones[f"foot_{side}"]
                pts.append((f / FPS, foot.tail[1], foot.tail[2]))
            if side == "l":
                print("FOOTL", name, [(round(t, 2), round(y, 2), round(z, 2)) for t, y, z in pts])
            ys = [p[1] for p in pts[:-1]]
            speeds.append((max(ys) - min(ys)) / (0.55 * length / FPS))  # shortcut: stance is ~55% of the cycle
        stats["stance_speed"] = float(np.mean(speeds)) if speeds else 0.0
    for pb in rig.pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, 0, act)
    rig.animation_data.action = None
    bpy.context.scene.render.fps = FPS
    bpy.context.scene.frame_end = max(bpy.context.scene.frame_end, length)
    print("ACTION", name, length, "frames", {k: round(v, 3) for k, v in stats.items()})
    return stats


# ------------------------------------------------------------------------------------------------ pose helpers
def tw(t, k=1, ph=0.0):
    return math.sin(2 * math.pi * (k * t + ph))


def bump(t, a, b):
    """0 outside [a, b], a smooth 0..1..0 hill inside."""
    if t <= a or t >= b:
        return 0.0
    return math.sin(math.pi * (t - a) / (b - a)) ** 2


def hang(extra=None, ar=ARM):
    """Arms hanging beside the body; `extra` adds to a bone's pose."""
    r = {"upperarm_l": (0, ar, 0), "upperarm_r": (0, -ar, 0)}
    for b, e in (extra or {}).items():
        base = r.get(b, (0, 0, 0))
        r[b] = tuple(x + y for x, y in zip(base, e))
    return r


def put(r, bone, *e):
    r[bone] = tuple(x + y for x, y in zip(r.get(bone, (0, 0, 0)), e))


def gait(t, amp=25.0, knee=52.0, arm=14.0, twist=5.0, lean=3.0, lag_l=1.0, hunch=0.0):
    """A walking cycle for t in 0..1 (one cycle = two steps). Returns rots, moves."""
    p = 2 * math.pi * t
    r = hang()
    m = {}
    for side, s, key in (("l", 1, "l"), ("r", -1, "r")):
        ph = p if side == "l" else p + math.pi
        a = amp * (lag_l if side == "l" else 1.0)
        th = -a * math.sin(ph)
        ca = 6 + knee * max(0.0, math.cos(ph + 0.3)) ** 2
        put(r, f"thigh_{side}", th, 0, 0)
        put(r, f"calf_{side}", ca, 0, 0)
        stance = max(0.0, -math.cos(ph))
        put(r, f"foot_{side}", -(th + ca) * 0.95 + 9 * max(0.0, math.cos(ph + 0.5)) ** 2, 0, 0)
        put(r, f"upperarm_{side}", arm * math.sin(ph), 0, 0)
        put(r, f"lowerarm_{side}", -10 - 14 * max(0.0, -math.sin(ph)), 0, 0)
    put(r, "pelvis", 0, 2.2 * math.sin(p), -twist * math.sin(p))
    put(r, "spine_01", lean * 0.4, -1.6 * math.sin(p), twist * 0.5 * math.sin(p))
    put(r, "spine_02", lean * 0.3 + hunch * 0.5, 0, twist * 0.7 * math.sin(p))
    put(r, "spine_03", lean * 0.3 + hunch * 0.5, 0, twist * 0.7 * math.sin(p))
    put(r, "head", -lean - hunch * 0.9, 0, -twist * 0.6 * math.sin(p))
    m["pelvis"] = (0.012 * math.sin(p), 0, 0)
    return r, m


# ------------------------------------------------------------------------------------------------ texture helpers
def pixels(img):
    a = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)


def put_pixels(img, a):
    img.pixels.foreach_set(a.reshape(-1))
    img.update()


def principled(mat):
    return next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if mat.node_tree else None


def tint(mat, rgb, keep=0.35, gain=1.0):
    """Recolour a material's base colour texture (or flat colour): luminance * rgb, `keep` of the original colour."""
    img = mh.image_of(mat)
    rgb = np.array(rgb, dtype=np.float32)
    if img is None:
        bsdf = principled(mat)
        if bsdf:
            bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
        return
    a = pixels(img)
    lum = (a[..., 0] * 0.3 + a[..., 1] * 0.59 + a[..., 2] * 0.11)[..., None]
    mean = max(float(lum.mean()), 1e-3)
    out = (lum / mean * 0.5) * rgb * 2 * gain * (1 - keep) + a[..., :3] * keep * rgb * 2 * gain
    a[..., :3] = np.clip(out, 0, 1)
    put_pixels(img, a)


def brown_eyes(human):
    """Recolour the blue iris of the MPFB eyes to dark brown (sclera and lashes untouched)."""
    for o in mh.objects_of(human):
        if "high-poly" not in o.name:
            continue
        for mat in o.data.materials:
            img = mh.image_of(mat) if mat else None
            if img is None:
                continue
            a = pixels(img)
            blue = (a[..., 2] > a[..., 0] + 0.06)
            lum = (a[..., 0] * 0.3 + a[..., 1] * 0.59 + a[..., 2] * 0.11)
            a[..., 0] = np.where(blue, lum * 0.95, a[..., 0])
            a[..., 1] = np.where(blue, lum * 0.62, a[..., 1])
            a[..., 2] = np.where(blue, lum * 0.40, a[..., 2])
            put_pixels(img, a)


def obj_by_hint(human, hint: str):
    return [o for o in mh.objects_of(human) if hint.lower() in (o.name + " " + " ".join(m.name for m in o.data.materials if m)).lower()]


def skin_image(human):
    if human.data.materials and human.data.materials[0]:
        img = mh.image_of(human.data.materials[0])
        if img is not None:
            return human, human.data.materials[0], img
    return None, None, None


def uv_at(mesh_obj, world_point):
    """UV (0..1) of the basemesh vertex nearest to a world point."""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = mesh_obj.evaluated_get(dg)
    me = ev.to_mesh()
    inv = mesh_obj.matrix_world.inverted()
    p = inv @ Vector(world_point)
    best = min(range(len(me.vertices)), key=lambda i: (me.vertices[i].co - p).length_squared)
    uvl = me.uv_layers.active
    uv = None
    for loop in me.loops:
        if loop.vertex_index == best:
            uv = tuple(uvl.data[loop.index].uv)
            break
    ev.to_mesh_clear()
    return uv


def blob(a, uv, radius_px, rgb, strength, squash=1.0):
    """Soft round smear painted into an RGBA array at a UV position."""
    h, w = a.shape[:2]
    cx, cy = uv[0] * w, uv[1] * h  # Blender image rows run bottom-up, like uv
    y0, y1 = max(0, int(cy - radius_px * squash * 2)), min(h, int(cy + radius_px * squash * 2) + 1)
    x0, x1 = max(0, int(cx - radius_px * 2)), min(w, int(cx + radius_px * 2) + 1)
    if y1 <= y0 or x1 <= x0:
        return
    yy, xx = np.mgrid[y0:y1, x0:x1]
    d2 = ((xx - cx) / radius_px) ** 2 + ((yy - cy) / (radius_px * squash)) ** 2
    k = (np.exp(-d2 * 1.5) * strength)[..., None]
    a[y0:y1, x0:x1, :3] = a[y0:y1, x0:x1, :3] * (1 - k) + np.array(rgb, dtype=np.float32) * k


def speckle(a, uv, radius_px, rgb, strength, n, rng):
    for _ in range(n):
        ox, oy = rng.normal(0, radius_px, 2)
        blob(a, (uv[0] + ox / a.shape[1], uv[1] + oy / a.shape[0]), rng.uniform(1.5, 4), rgb, strength * rng.uniform(0.4, 1))


# ------------------------------------------------------------------------------------------------------ the people
RATIO = {"Human": 0.6, "elvs_male_shirt": 0.45, "sweater": 0.6, "glasses": 0.35, "shoes": 0.7, "short02": 0.8}


def lighten(human):
    """Bake helpers away, cut triangles with Decimate and shrink the clothes textures (skin keeps 1024)."""
    from bl_ext.user_default.mpfb.services.exportservice import ExportService
    ExportService.bake_modifiers_remove_helpers(human, bake_masks=True, remove_helpers=True)
    for o in mh.objects_of(human):
        ratio = next((r for k, r in RATIO.items() if (k == o.name or k in o.name) and (k != "Human" or o is human)), 1.0)
        if ratio < 1.0:
            bpy.context.view_layer.objects.active = o
            md = o.modifiers.new("lite", "DECIMATE")
            md.ratio = ratio
            md.use_collapse_triangulate = True
    for img in bpy.data.images:
        if img.size[0] > 512 and not any(k in img.name.lower() for k in ("skin", "diffuse2", "diffuse3")):
            img.scale(512, 512)


def finish(human, rig, name, report):
    lighten(human)
    size = mh.export_glb(human, rig, f"public/models/people/{name}.glb", max_texture=1024)
    tris = 0
    dg = bpy.context.evaluated_depsgraph_get()
    for o in mh.objects_of(human):
        ev = o.evaluated_get(dg).to_mesh()
        ev.calc_loop_triangles()
        tris += len(ev.loop_triangles)
        print("MESH", o.name, len(ev.loop_triangles))
    print("RESULT", name, f"{size / 1e6:.2f} MB", tris, "tris", report)


def build_owner():
    mh.clear_scene()
    human, rig = mh.make_human(
        mh.macro(gender=1.0, age=0.77, weight=0.64, muscle=0.42, height=0.62, proportions=0.45,
                 asian=0.45, caucasian=0.5, african=0.05),
        skin="middleage_asian_male",
        assets=[("eyes", "high-poly"), ("eyebrows", "eyebrow008"), ("eyelashes", "eyelashes01"),
                ("hair", "short02"),
                ("clothes", "elvs_male_shirt_untucked_bd1"), ("clothes", "mindfront_knitted_sweater_01"),
                ("clothes", "toigo_wool_pants"), ("clothes", "shoes01"), ("clothes", "kwnet_at_optical_glasses")],
    )
    mh.shrink_images(1024)
    for o in mh.objects_of(human):
        for mat in o.data.materials:
            if not mat:
                continue
            key = (o.name + mat.name).lower()
            if "skin" in key or o is human:
                tint(mat, (0.78, 0.55, 0.40), keep=0.2, gain=1.0)
            elif "short02" in key or "hair" in key:
                tint(mat, (0.62, 0.62, 0.64), keep=0.0, gain=1.15)
            elif "brow" in key:
                tint(mat, (0.45, 0.45, 0.46), keep=0.0)
            elif "sweater" in key or "knit" in key or "cardigan" in key:
                tint(mat, (0.36, 0.30, 0.25), keep=0.25)
            elif "shirt" in key:
                tint(mat, (0.78, 0.82, 0.88), keep=0.3)
            elif "pants" in key:
                tint(mat, (0.20, 0.20, 0.22), keep=0.2)
    brown_eyes(human)
    print("DIM", human.dimensions)
    for o in mh.objects_of(human):  # push the cardigan off the shirt so they do not fight
        if "sweater" in o.name.lower():
            for v in o.data.vertices:
                v.co += v.normal * 0.010

    def idle(t):
        r = hang({"upperarm_l": (tw(t, 1, 0.3) * 1.2, 0, 0), "upperarm_r": (tw(t, 1, 0.3) * 1.2, 0, 0)})
        put(r, "lowerarm_l", -6, 0, 0)
        put(r, "lowerarm_r", -6, 0, 0)
        put(r, "spine_02", 1.0 * tw(t), 0, 0)
        put(r, "spine_03", 1.6 * tw(t), 0, 1.5 * tw(t, 1, 0.25))
        put(r, "clavicle_l", 0, -1.5 * tw(t), 0)
        put(r, "clavicle_r", 0, 1.5 * tw(t), 0)
        put(r, "neck_01", 2 - 1.0 * tw(t), 0, 3 * tw(t, 1, 0.1))
        put(r, "head", 3 - 0.8 * tw(t), 0, 4 * tw(t, 1, 0.1))
        put(r, "pelvis", 0, 1.8 * tw(t), 0)
        put(r, "spine_01", 0, -1.6 * tw(t), 0)
        return r, {"pelvis": (0.010 * tw(t), 0, 0)}

    def talk(t):
        r, m = idle(t)
        g1 = bump(t, 0.20, 0.55)
        g2 = bump(t, 0.62, 0.88)
        put(r, "upperarm_r", -34 * g1, 7 * g1, 0)
        put(r, "lowerarm_r", -62 * g1 - 6 * g1 * tw(t, 4), 0, 0)
        put(r, "hand_r", -10 * g1, 0, 12 * g1 * tw(t, 4))
        put(r, "upperarm_l", -14 * g2, -4 * g2, 0)
        put(r, "lowerarm_l", -34 * g2, 0, 0)
        put(r, "head", 3 * tw(t, 3) + 1 * g1, 0, 3 * tw(t, 2, 0.2))
        put(r, "neck_01", 1.5 * tw(t, 3, 0.05), 0, 0)
        put(r, "spine_03", -1.0 * g1, 0, 2.5 * g1)
        return r, m

    def walk(t):
        return gait(t, amp=18, knee=48, arm=11, twist=5, lean=2)

    stats = {}
    mh.shrink_images(1024)
    bake(rig, "idle", 96, 4, idle)
    bake(rig, "talk", 96, 4, talk)
    stats["walk"] = bake(rig, "walk", 30, 2, walk, ground=True)
    finish(human, rig, "owner", stats)


def build_ravi():
    mh.clear_scene()
    human, rig = mh.make_human(
        mh.macro(gender=1.0, age=0.52, weight=0.33, muscle=0.40, height=0.46, proportions=0.5,
                 asian=0.45, caucasian=0.5, african=0.05),
        skin="young_asian_male",
        assets=[("eyes", "high-poly"), ("eyebrows", "eyebrow003"), ("eyelashes", "eyelashes01"),
                ("hair", "short04"),
                ("clothes", "namuhekam_male_polo_shirt"), ("clothes", "cortu_cargo_pants"),
                ("clothes", "shoes02")],
    )
    mh.shrink_images(1024)
    for o in mh.objects_of(human):
        for mat in o.data.materials:
            if not mat:
                continue
            key = (o.name + mat.name).lower()
            if "skin" in key or o is human:
                tint(mat, (0.74, 0.52, 0.38), keep=0.2)
            elif "short04" in key or "hair" in key:
                tint(mat, (0.12, 0.10, 0.09), keep=0.0, gain=1.0)
            elif "brow" in key:
                tint(mat, (0.07, 0.065, 0.065), keep=0.0)
            elif "polo" in key:
                tint(mat, (0.62, 0.17, 0.17), keep=0.15)
            elif "cargo" in key:
                tint(mat, (0.30, 0.31, 0.27), keep=0.3)
    brown_eyes(human)
    print("DIM", human.dimensions)
    # dirt and a bruise on the skin, painted at the UV of real points on the face
    so, smat, simg = skin_image(human)
    if simg is not None:
        a = pixels(simg)
        rng = np.random.default_rng(7)
        head = rig.matrix_world @ rig.data.bones["head"].head_local
        top = rig.data.bones["head"].tail_local
        cheek = uv_at(so, (head.x + 0.07, head.y - 0.09, head.z + 0.04))
        eye = uv_at(so, (head.x - 0.032, head.y - 0.1, head.z + 0.075))
        chin = uv_at(so, (head.x, head.y - 0.1, head.z - 0.01))
        brow = uv_at(so, (head.x + 0.045, head.y - 0.09, head.z + 0.115))
        for uv, r, rgb, s in ((cheek, 26, (0.35, 0.18, 0.20), 0.45), (eye, 16, (0.32, 0.17, 0.26), 0.5),
                              (chin, 30, (0.20, 0.14, 0.10), 0.35), (brow, 10, (0.25, 0.04, 0.04), 0.5)):
            if uv:
                blob(a, uv, r, rgb, s, 0.8)
        for uv in (cheek, chin, brow):
            if uv:
                speckle(a, uv, 26, (0.14, 0.11, 0.09), 0.35, 14, rng)
        put_pixels(simg, a)
    else:
        print("NO SKIN IMAGE")

    def hunch_base(t, depth=1.0):
        r = hang({"upperarm_l": (-14, 3, 0), "upperarm_r": (-14, -3, 0)})
        put(r, "lowerarm_l", -46, 0, 0)
        put(r, "lowerarm_r", -46, 0, 0)
        put(r, "clavicle_l", 0, -7, 0)
        put(r, "clavicle_r", 0, 7, 0)
        put(r, "spine_01", 6 * depth, 0, 0)
        put(r, "spine_02", 8 * depth, 0, 0)
        put(r, "spine_03", 6 * depth, 0, 0)
        put(r, "neck_01", 8 * depth, 0, 0)
        put(r, "head", -4 * depth, 0, 0)
        return r

    def idle_scared(t):
        r = hunch_base(t)
        look = math.sin(2 * math.pi * t) * 0.8 + math.sin(4 * math.pi * t + 1) * 0.35
        put(r, "head", 3 * tw(t, 3), 0, 38 * look)
        put(r, "neck_01", 0, 0, 14 * look)
        put(r, "spine_03", 1.4 * tw(t, 2), 0, -6 * look)
        put(r, "upperarm_l", 2 * tw(t, 4), 0, 0)
        put(r, "upperarm_r", 2 * tw(t, 4, 0.25), 0, 0)
        put(r, "clavicle_l", 0, -2 * tw(t, 3), 0)
        put(r, "clavicle_r", 0, 2 * tw(t, 3), 0)
        put(r, "pelvis", 0, 1.5 * tw(t), 0)
        return r, {"pelvis": (0.008 * tw(t), 0, 0)}

    def walk(t):
        r, m = gait(t, amp=29, knee=55, arm=7, twist=5, lean=5, hunch=7)
        put(r, "upperarm_l", -12, 3, 0)
        put(r, "upperarm_r", -12, -3, 0)
        put(r, "lowerarm_l", -34, 0, 0)
        put(r, "lowerarm_r", -34, 0, 0)
        put(r, "head", 0, 0, 16 * tw(t, 1, 0.1))
        return r, m

    def stumble(t):
        r, m = gait(t, amp=15, knee=36, arm=5, twist=9, lean=8, lag_l=0.7, hunch=8)
        p = 2 * math.pi * t
        put(r, "upperarm_l", -18, 22 + 8 * math.sin(p), 0)
        put(r, "upperarm_r", -14, -22 - 8 * math.sin(p + 1), 0)
        put(r, "lowerarm_l", -30, 0, 0)
        put(r, "lowerarm_r", -34, 0, 0)
        put(r, "spine_01", 0, 0, 5 * math.sin(p))
        put(r, "spine_03", 0, 7 * math.sin(p + 0.8), 0)
        put(r, "head", 8 + 4 * math.sin(2 * p), 6 * math.sin(p + 0.5), 14 * math.sin(p))
        put(r, "pelvis", 0, 5 * math.sin(p), 0)
        return r, m

    def crouch_hide(t):
        r = hang({"upperarm_l": (-28, -8, 0), "upperarm_r": (-28, 8, 0)})
        put(r, "lowerarm_l", -62, 0, 0)
        put(r, "lowerarm_r", -62, 0, 0)
        for s in ("l", "r"):
            put(r, f"thigh_{s}", -108, 4 if s == "l" else -4, 0)
            put(r, f"calf_{s}", 126, 0, 0)
            put(r, f"foot_{s}", -20, 0, 0)
        put(r, "pelvis", 8, 0, 0)
        put(r, "spine_01", 20, 0, 0)
        put(r, "spine_02", 18 + 1.5 * tw(t, 1), 0, 0)
        put(r, "spine_03", 8, 0, 0)
        put(r, "neck_01", 4, 0, 0)
        look = math.sin(2 * math.pi * t * 1) * 0.7 + math.sin(2 * math.pi * 2 * t + 1.7) * 0.3
        put(r, "head", -26 + 2 * tw(t, 3), 0, 36 * look)
        put(r, "neck_01", 0, 0, 12 * look)
        return r, {"pelvis": (0, 0.18, 0)}

    def type_keypad(t):
        r = hang({"upperarm_l": (-8, 4, 0)})
        put(r, "lowerarm_l", -22, 0, 0)
        tap = max(0.0, math.sin(2 * math.pi * 4 * t)) ** 3
        put(r, "upperarm_r", -52, 12, 0)
        put(r, "lowerarm_r", -70 - 7 * tap, 0, 0)
        put(r, "hand_r", -8 + 6 * tap, 0, 0)
        put(r, "spine_01", 3, 0, 0)
        put(r, "spine_02", 4 + 1.0 * tw(t), 0, 0)
        put(r, "spine_03", 3, 0, 0)
        put(r, "neck_01", 6, 0, 0)
        put(r, "head", 4 + 2 * tap, 0, 3 * tw(t, 1, 0.3))
        return r, {"pelvis": (0.006 * tw(t), 0, 0)}

    def taken(t):
        a = min(1.0, t / 0.22)
        a = a * a * (3 - 2 * a)
        fl = math.sin(2 * math.pi * 3 * t)
        r = hang()
        put(r, "pelvis", -62 * a, 0, 0)
        put(r, "spine_02", -8 * a, 0, 0)
        put(r, "neck_01", -14 * a, 0, 0)
        put(r, "head", -18 * a, 0, 8 * fl)
        for s, sgn in (("l", 1), ("r", -1)):
            put(r, f"upperarm_{s}", -122 * a + 10 * fl * a, -sgn * 14 * a, 0)
            put(r, f"lowerarm_{s}", -12 * a, 0, 0)
            put(r, f"thigh_{s}", 18 * a * (1 if s == "l" else -1) * fl + 8 * a, 0, 0)
            put(r, f"calf_{s}", 30 * a * max(0.0, fl if s == "l" else -fl) + 8 * a, 0, 0)
            put(r, f"foot_{s}", 14 * a, 0, 0)
        return r, {"pelvis": (0, 0.30 * a, -0.50 * a)}

    stats = {}
    bake(rig, "idle_scared", 96, 4, idle_scared)
    stats["walk"] = bake(rig, "walk", 24, 2, walk, ground=True)
    stats["stumble"] = bake(rig, "stumble", 36, 3, stumble, ground=True)
    bake(rig, "crouch_hide", 72, 4, crouch_hide, ground=True)
    bake(rig, "type_keypad", 72, 4, type_keypad)
    bake(rig, "taken", 36, 3, taken, loop=False)
    finish(human, rig, "ravi", stats)


def inspect():
    mh.clear_scene()
    human, rig = mh.make_human(mh.macro(gender=1.0), skin="middleage_asian_male")
    for b in rig.data.bones:
        print("BONE", b.name, tuple(round(x, 3) for x in b.head_local), tuple(round(x, 3) for x in b.tail_local))
    print("DIM", human.dimensions)


if __name__ == "__main__":
    which = (mh.args() or ["inspect"])[0]
    {"owner": build_owner, "ravi": build_ravi, "inspect": inspect}[which]()
