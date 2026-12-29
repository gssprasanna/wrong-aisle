"""
Pose and texture helpers for make_scares.py (scare figures). Built on mpfb_common.

Poses are written in ARMATURE axes (Blender: +X = the character's left, -Y = forward, +Z = up), not bone-local axes:
    spec = {"upperarm_l": ("aim", (0.3, -1, 0.2)),   # point the bone along a direction
            "head": (20, 0, 35),                      # extra rotation in degrees (X pitch, Y roll, Z yaw), applied after the parent's
            "loc:Root": (0, -0.3, 0),                 # move a bone (metres, armature axes)
            "scl:neck_01": (1, 3, 1)}                 # scale in bone-local axes
+X rotation tips the face downward, +Z turns it to the character's left.
Bones not named follow their parent.
"""
import math

import bpy
import numpy as np
from mathutils import Euler, Matrix, Quaternion, Vector

import mpfb_common as mh


def solve_pose(rig, spec: dict) -> dict:
    """spec -> {bone: (local quaternion, local location or None, local scale or None)} for every bone in spec."""
    W: dict[str, Matrix] = {}
    out = {}
    for b in rig.data.bones:
        Rr = b.matrix_local.to_3x3()
        Wp = W[b.parent.name] if b.parent else Matrix.Identity(3)
        s = spec.get(b.name)
        if s is None:
            Wb = Wp
        elif s[0] == "aim":
            d_rest = (b.tail_local - b.head_local).normalized()
            tgt = Vector(s[1]).normalized()
            Wb = d_rest.rotation_difference(tgt).to_matrix()
            if len(s) > 2:
                Wb = Matrix.Rotation(math.radians(s[2]), 3, tgt) @ Wb
        else:
            Wb = Euler([math.radians(v) for v in s], "XYZ").to_matrix() @ Wp
        W[b.name] = Wb
        loc = spec.get("loc:" + b.name)
        scl = spec.get("scl:" + b.name)
        if s is not None or loc is not None or scl is not None:
            q = (Rr.inverted() @ Wp.inverted() @ Wb @ Rr).to_quaternion()
            lv = (Rr.inverted() @ Wp.inverted() @ Vector(loc)) if loc is not None else None
            out[b.name] = (q, lv, Vector(scl) if scl is not None else None)
    return out


def make_action(rig, name: str, frames, fps: int = 24):
    """frames: [(frame, spec), ...]. Keys every bone any frame mentions, on every frame. Pushed to an NLA track."""
    bpy.context.view_layer.objects.active = rig
    rig.animation_data_create()
    action = bpy.data.actions.new(name)
    rig.animation_data.action = action
    solved = [(f, solve_pose(rig, sp)) for f, sp in frames]
    used = {b for _, s in solved for b in s}
    has_loc = {b for _, s in solved for b, v in s.items() if v[1] is not None}
    has_scl = {b for _, s in solved for b, v in s.items() if v[2] is not None}
    for bn in used:
        rig.pose.bones[bn].rotation_mode = "QUATERNION"
    prev = {}
    for f, s in solved:
        for bn in used:
            pb = rig.pose.bones[bn]
            q, lv, sv = s.get(bn, (None, None, None))
            q = q.copy() if q is not None else Quaternion((1, 0, 0, 0))
            if bn in prev and prev[bn].dot(q) < 0:  # same hemisphere as the last key, or the clip spins the long way
                q.negate()
            prev[bn] = q
            pb.rotation_quaternion = q
            pb.keyframe_insert("rotation_quaternion", frame=f)
            if bn in has_loc:
                pb.location = lv if lv is not None else (0, 0, 0)
                pb.keyframe_insert("location", frame=f)
            if bn in has_scl:
                pb.scale = sv if sv is not None else (1, 1, 1)
                pb.keyframe_insert("scale", frame=f)
    for pb in rig.pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
        pb.scale = (1, 1, 1)
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, int(action.frame_range[0]), action)
    rig.animation_data.action = None
    bpy.context.scene.render.fps = fps
    return action


def fix_alpha_materials() -> None:
    """Hair cards need an alpha-clip look; nothing to do for opaque materials."""


# ---------------------------------------------------------------- textures

def small(img, px: int) -> None:
    if max(img.size) > px:
        img.scale(px, max(1, int(px * img.size[1] / img.size[0])))


def get_px(img) -> np.ndarray:
    a = np.empty(img.size[0] * img.size[1] * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)


def set_px(img, a: np.ndarray) -> None:
    img.pixels.foreach_set(a.ravel())
    img.update()
    img.pack()


def mat_image(obj, slot: int = 0):
    m = obj.data.materials[slot]
    return m, mh.image_of(m)


def tint(img, mul=(1, 1, 1), add=(0, 0, 0), px: int = 1024, keep_alpha: bool = True) -> np.ndarray:
    small(img, px)
    a = get_px(img)
    a[..., :3] = np.clip(a[..., :3] * np.array(mul, np.float32) + np.array(add, np.float32), 0, 1)
    set_px(img, a)
    return a


def desat(img, amount: float, px: int = 1024) -> None:
    """Pull colours toward grey (amount 0..1): dead skin has no pink in it."""
    small(img, px)
    a = get_px(img)
    g = a[..., :3] @ np.array([0.3, 0.55, 0.15], np.float32)
    a[..., :3] = a[..., :3] * (1 - amount) + g[..., None] * amount
    set_px(img, a)


def grime(img, seed: int, strength: float = 0.25, px: int = 1024) -> None:
    """Fine dirty noise over the whole texture, darkening it unevenly (cloth reads as worn, not as a plate)."""
    small(img, px)
    a = get_px(img)
    h, w = a.shape[:2]
    rng = np.random.default_rng(seed)
    coarse = rng.random((h // 16 + 1, w // 16 + 1)).astype(np.float32)
    coarse = np.kron(coarse, np.ones((16, 16), np.float32))[:h, :w]
    fine = rng.random((h, w)).astype(np.float32)
    k = 1 - strength * (0.6 * coarse + 0.4 * fine)
    a[..., :3] *= k[..., None]
    set_px(img, a)


def blotches(img, seed: int, n: int, color, alpha=(0.2, 0.6), radius=(0.01, 0.06), px: int = 1024) -> None:
    """Soft round stains (blood, grime, damp) at random places; UV layout does not matter for dirt."""
    small(img, px)
    a = get_px(img)
    h, w = a.shape[:2]
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:h, 0:w]
    col = np.array(color, np.float32)
    for _ in range(n):
        cx, cy = rng.uniform(0, w), rng.uniform(0, h)
        r = rng.uniform(*radius) * w
        al = rng.uniform(*alpha)
        x0, x1 = int(max(0, cx - r)), int(min(w, cx + r + 1))
        y0, y1 = int(max(0, cy - r)), int(min(h, cy + r + 1))
        if x1 <= x0 or y1 <= y0:
            continue
        d = np.sqrt((xx[y0:y1, x0:x1] - cx) ** 2 + (yy[y0:y1, x0:x1] - cy) ** 2) / r
        k = np.clip(1 - d, 0, 1)[..., None] ** 0.7 * al
        a[y0:y1, x0:x1, :3] = a[y0:y1, x0:x1, :3] * (1 - k) + col * k
    set_px(img, a)


def streaks(img, seed: int, n: int, color, alpha=(0.2, 0.5), width=(0.004, 0.012), length=(0.1, 0.4), px: int = 1024) -> None:
    """Vertical drips and stains (UV v runs up the body for most MakeHuman clothes)."""
    small(img, px)
    a = get_px(img)
    h, w = a.shape[:2]
    rng = np.random.default_rng(seed)
    col = np.array(color, np.float32)
    for _ in range(n):
        cx = int(rng.uniform(0, w))
        wd = max(1, int(rng.uniform(*width) * w))
        y1 = int(rng.uniform(0.2, 1.0) * h)
        ln = int(rng.uniform(*length) * h)
        y0 = max(0, y1 - ln)
        al = rng.uniform(*alpha)
        ramp = np.linspace(0.2, 1.0, y1 - y0)[:, None, None] if y1 > y0 else None
        if ramp is None:
            continue
        xs = slice(max(0, cx - wd), min(w, cx + wd))
        a[y0:y1, xs, :3] = a[y0:y1, xs, :3] * (1 - al * ramp) + col * al * ramp
    set_px(img, a)


def set_roughness(material, value: float) -> None:
    if not material.node_tree:
        return
    for n in material.node_tree.nodes:
        if n.type == "BSDF_PRINCIPLED":
            n.inputs["Roughness"].default_value = value
            if "Specular IOR Level" in n.inputs:
                n.inputs["Specular IOR Level"].default_value = 0.2


def find_obj(human, key: str):
    for o in mh.objects_of(human):
        if key.lower() in o.name.lower():
            return o
    return None


def tri_count() -> int:
    deps = bpy.context.evaluated_depsgraph_get()
    n = 0
    for o in bpy.data.objects:
        if o.type == "MESH":
            n += sum(len(p.vertices) - 2 for p in o.evaluated_get(deps).data.polygons)
    return n
