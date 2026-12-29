"""
W-G helpers on top of mpfb_common for the ghosts: reshape a baked human, add a jaw bone, paint textures with numpy,
add rigid skinned parts, and bake clips from poses written in the game's "ghost frame".

Ghost frame (same as three.js rig.root when the ghost faces -Z at yaw 0): +X = right of the ghost's view, +Y up,
-Z forward. A rotation (rx, ry, rz) is Rx @ Ry @ Rz like three.js Euler XYZ. For a limb hanging down,
rx > 0 swings it forward. For something pointing up (spine, neck, head) rx < 0 leans it forward.
ry > 0 turns the ghost to its left. rz > 0 swings a hanging limb toward +X (the ghost's left).
Poses are FK: each bone's rotation is applied in that frame after its parents' (the same as three-side bend()).
"""
import math

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

import mpfb_common as mh

# ghost frame -> Blender armature space (forward -Z -> -Y, up Y -> Z, ghost X -> -X)
M = Matrix(((-1, 0, 0), (0, 0, 1), (0, 1, 0)))


def rot(x=0.0, y=0.0, z=0.0) -> Matrix:
    """Rx @ Ry @ Rz, degrees, in the ghost frame."""
    rx = Euler((math.radians(x), 0, 0), "XYZ").to_matrix()
    ry = Euler((0, math.radians(y), 0), "XYZ").to_matrix()
    rz = Euler((0, 0, math.radians(z)), "XYZ").to_matrix()
    return rx @ ry @ rz


def bone_quat(rig, bone_name: str, euler_deg):
    b = rig.data.bones[bone_name]
    rb = b.matrix_local.to_3x3()
    r = M @ rot(*euler_deg) @ M.transposed()
    return (rb.inverted() @ r @ rb).to_quaternion()


# --------------------------------------------------------------------------- build / reshape

def meshes(human):
    return mh.objects_of(human)


def bake_shape_keys(human) -> None:
    """Freeze the macro shape keys so vertex coordinates are the real, final ones."""
    for o in meshes(human):
        if o.data.shape_keys:
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.shape_key_remove(all=True, apply_mix=True)


def reshape(human, rig, scales: dict) -> None:
    """
    Stretch bones in pose mode and bake the result into the mesh and the rest pose.
    scales = {bone: (sx, sy, sz)} bone-local; a bone listed in NOINHERIT-style names does not pass scale to children.
    """
    objs = meshes(human)
    masks = [(m, m.show_viewport) for o in objs for m in o.modifiers if m.type == "MASK"]
    for m, _ in masks:
        m.show_viewport = False
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="POSE")
    for name, s in scales.items():
        pb = rig.pose.bones[name]
        pb.scale = s
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    for o in objs:
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        co = np.empty(len(me.vertices) * 3, dtype=np.float32)
        me.vertices.foreach_get("co", co)
        ev.to_mesh_clear()
        o.data.vertices.foreach_set("co", co)
        o.data.update()
    bpy.ops.pose.select_all(action="SELECT")
    bpy.ops.pose.armature_apply(selected=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    for m, v in masks:
        m.show_viewport = v


def no_scale_inherit(rig, names) -> None:
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for n in names:
        rig.data.edit_bones[n].inherit_scale = "NONE"
    bpy.ops.object.mode_set(mode="OBJECT")


def world_verts(obj) -> np.ndarray:
    co = np.empty(len(obj.data.vertices) * 3, dtype=np.float64)
    obj.data.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    m = np.array(obj.matrix_world)
    return co @ m[:3, :3].T + m[:3, 3]


def set_world_verts(obj, pts: np.ndarray) -> None:
    m = np.array(obj.matrix_world.inverted())
    co = pts @ m[:3, :3].T + m[:3, 3]
    obj.data.vertices.foreach_set("co", co.astype(np.float32).ravel())
    obj.data.update()


def vg_center(obj, name: str, minw: float = 0.5) -> Vector:
    gi = obj.vertex_groups[name].index
    pts = [obj.matrix_world @ v.co for v in obj.data.vertices if any(g.group == gi and g.weight > minw for g in v.groups)]
    return sum(pts, Vector()) / len(pts)


def vertex_weights(obj, group: str) -> np.ndarray:
    gi = obj.vertex_groups[group].index
    w = np.zeros(len(obj.data.vertices))
    for v in obj.data.vertices:
        for g in v.groups:
            if g.group == gi:
                w[v.index] = g.weight
    return w


def set_weights(obj, group: str, w: np.ndarray) -> None:
    vg = obj.vertex_groups.get(group) or obj.vertex_groups.new(name=group)
    vg.remove(range(len(obj.data.vertices))) if len(obj.data.vertices) else None
    for i in np.nonzero(w > 1e-4)[0]:
        vg.add([int(i)], float(min(1.0, w[i])), "REPLACE")


def smooth(a, b, x):
    k = np.clip((x - a) / (b - a), 0.0, 1.0)
    return k * k * (3 - 2 * k)


# --------------------------------------------------------------------------- jaw

def add_jaw(human, rig, hinge: Vector, mouth_z: float, chin_z: float, reach: float = 0.03, extra_names=("teeth_base", "tongue01"), skin: bool = True) -> None:
    """
    Add a `jaw` bone (child of head) hinged at `hinge` (world) and move the lower-face weights to it.
    Verts below mouth_z and in front of the hinge go to the jaw, fading in over `reach` metres above the lip line.
    The lower teeth and the tongue follow the jaw whole.
    """
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    eb = rig.data.edit_bones.new("jaw")
    eb.parent = rig.data.edit_bones["head"]
    eb.head = hinge
    eb.tail = Vector((hinge.x, hinge.y - 0.09, hinge.z - 0.035))
    eb.use_deform = True
    bpy.ops.object.mode_set(mode="OBJECT")
    bone_groups = {b.name for b in rig.data.bones if b.name != "jaw"}
    for o in (meshes(human) if skin else []):
        short = o.name.split(".")[-1]
        is_body = o.parent is not None and o.name == human.name
        is_extra = short in extra_names
        if not (is_body or is_extra):
            continue
        p = world_verts(o)
        if is_body:
            w = smooth(mouth_z + reach, mouth_z, p[:, 2]) * smooth(hinge.y + 0.01, hinge.y - 0.05, p[:, 1])
            w *= (p[:, 2] > chin_z - 0.02) * (p[:, 2] < mouth_z + reach + 0.01)
            w *= (np.abs(p[:, 0]) < 0.11)
        elif short == "tongue01":
            w = np.ones(len(p))
        else:  # teeth: lower row below the gap between the rows
            zs = np.sort(p[:, 2])
            gap = np.argmax(np.diff(zs))
            w = (p[:, 2] <= (zs[gap] + zs[gap + 1]) / 2).astype(float)
        move_weights(o, bone_groups, w, "jaw")


def move_weights(obj, bone_groups, w: np.ndarray, target: str) -> None:
    """Move fraction w[i] of every deform weight of vertex i onto `target`."""
    tg = obj.vertex_groups.get(target) or obj.vertex_groups.new(name=target)
    names = {g.index: g.name for g in obj.vertex_groups}
    for v in obj.data.vertices:
        f = float(w[v.index])
        if f <= 1e-4:
            continue
        total = 0.0
        for g in v.groups:
            if names.get(g.group) in bone_groups:
                total += g.weight * f
                obj.vertex_groups[g.group].add([v.index], g.weight * (1 - f), "REPLACE")
        if total > 0:
            tg.add([v.index], total, "ADD")


# --------------------------------------------------------------------------- textures

def pixels(img) -> np.ndarray:
    a = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)


def put_pixels(img, a: np.ndarray) -> None:
    img.pixels.foreach_set(np.clip(a, 0, 1).astype(np.float32).ravel())
    img.update()


def body_image(human):
    for m in human.data.materials:
        im = mh.image_of(m)
        if im:
            return im
    return None


def noise(h, w, seed, scale=8, octaves=4) -> np.ndarray:
    """Cheap value noise 0..1."""
    rng = np.random.default_rng(seed)
    out = np.zeros((h, w))
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        n = scale * (2 ** o)
        g = rng.random((n + 1, n + 1))
        ys = np.linspace(0, n, h, endpoint=False)
        xs = np.linspace(0, n, w, endpoint=False)
        y0, x0 = ys.astype(int), xs.astype(int)
        fy, fx = (ys - y0)[:, None], (xs - x0)[None, :]
        fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
        a = g[y0][:, x0] * (1 - fx) + g[y0][:, x0 + 1] * fx
        b = g[y0 + 1][:, x0] * (1 - fx) + g[y0 + 1][:, x0 + 1] * fx
        out += (a * (1 - fy) + b * fy) * amp
        tot += amp
        amp *= 0.5
    return out / tot


def uv_of_points(obj, pts: np.ndarray) -> np.ndarray:
    """UV (0..1) of the nearest surface vertex for each world point."""
    verts = world_verts(obj)
    uv = np.zeros((len(verts), 2))
    layer = obj.data.uv_layers.active.data
    for loop in obj.data.loops:
        uv[loop.vertex_index] = layer[loop.index].uv
    out = []
    for p in pts:
        i = int(np.argmin(((verts - p) ** 2).sum(axis=1)))
        out.append(uv[i])
    return np.array(out)


def uv_of_vertices(obj, idx) -> np.ndarray:
    uv = np.zeros((len(obj.data.vertices), 2))
    layer = obj.data.uv_layers.active.data
    for loop in obj.data.loops:
        uv[loop.vertex_index] = layer[loop.index].uv
    return uv[idx]


def draw_dots(a: np.ndarray, uvs: np.ndarray, radius: float, color, alpha: float = 1.0) -> None:
    h, w = a.shape[:2]
    for u, v in uvs:
        cx, cy = u * w, v * h
        x0, x1 = int(max(0, cx - radius - 1)), int(min(w, cx + radius + 2))
        y0, y1 = int(max(0, cy - radius - 1)), int(min(h, cy + radius + 2))
        yy, xx = np.mgrid[y0:y1, x0:x1]
        d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
        k = np.clip(radius + 0.5 - d, 0, 1)[..., None] * alpha
        a[y0:y1, x0:x1, :3] = a[y0:y1, x0:x1, :3] * (1 - k) + np.array(color[:3]) * k


def draw_line3d(a, obj, p0: Vector, p1: Vector, radius, color, steps=60, alpha=1.0) -> None:
    pts = np.array([list(p0.lerp(p1, i / steps)) for i in range(steps + 1)])
    draw_dots(a, uv_of_points(obj, pts), radius, color, alpha)


# --------------------------------------------------------------------------- rigid parts

def rigid_part(human, rig, obj, bone: str):
    """Skin a plain mesh 100% to one bone and parent it to the rig so it exports with the character."""
    obj.parent = rig
    obj.matrix_parent_inverse = rig.matrix_world.inverted()
    vg = obj.vertex_groups.new(name=bone)
    vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = rig
    return obj


def new_material(name: str, color, rough=0.6, metal=0.0, image=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color[:3], 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if image is not None:
        tex = m.node_tree.nodes.new("ShaderNodeTexImage")
        tex.image = image
        m.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return m


# --------------------------------------------------------------------------- clips

def make_clip(rig, name: str, frames: int, pose_fn, fps: int = 24, loop: bool = True):
    """
    Bake an action. pose_fn(phase 0..1) -> {bone: (rx, ry, rz) degrees} and optionally {"pelvis_loc": (x, y, z) metres}
    in the ghost frame. When loop, `frames` keys are written at phase i/frames and the first is repeated at the end.
    """
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="OBJECT")
    rig.animation_data_create()
    action = bpy.data.actions.new(name)
    rig.animation_data.action = action
    n = frames if loop else frames - 1
    for i in range(frames + (1 if loop else 0)):
        phase = (i % frames) / frames if loop else i / max(1, n)
        pose = pose_fn(phase)
        frame = 1 + i
        for bone, eul in pose.items():
            if bone == "pelvis_loc":
                continue
            local = bone.startswith("~")  # "~name": degrees in the bone's own axes (finger curl)
            pb = rig.pose.bones[bone[1:] if local else bone]
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = (Euler([math.radians(a) for a in eul], "XYZ").to_quaternion() if local
                                      else bone_quat(rig, bone, eul))
            pb.keyframe_insert("rotation_quaternion", frame=frame)
        if "pelvis_loc" in pose:
            b = rig.data.bones["pelvis"]
            d = M @ Vector(pose["pelvis_loc"])
            rig.pose.bones["pelvis"].location = b.matrix_local.to_3x3().inverted() @ d
        else:
            rig.pose.bones["pelvis"].location = (0, 0, 0)
        rig.pose.bones["pelvis"].keyframe_insert("location", frame=frame)
    for pb in rig.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, int(action.frame_range[0]), action)
    rig.animation_data.action = None
    bpy.context.scene.render.fps = fps
    return action
