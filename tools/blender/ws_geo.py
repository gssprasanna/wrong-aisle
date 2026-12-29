"""Extra geometry for the scare figures: hanging ribbons (wet hair) skinned to one bone."""
import bmesh
import bpy
from mathutils import Vector


def dark_material(name: str, color=(0.012, 0.012, 0.014), roughness: float = 0.3):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n = [x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED"][0]
    n.inputs["Base Color"].default_value = (*color, 1)
    n.inputs["Roughness"].default_value = roughness
    return m


def add_ribbons(rig, bone: str, strands, material, name: str = "hair_strands"):
    """
    strands: [(points [(x, y, z) armature space], width)]. Each ribbon tapers to a point and is as wide as `width`
    at the root, running perpendicular to the strand's horizontal direction away from the group's centre.
    All vertices are skinned 100% to `bone`.
    """
    bm = bmesh.new()
    total = sum(len(s) for s, _ in strands)
    cx = sum(p[0] for s, _ in strands for p in s) / total
    cy = sum(p[1] for s, _ in strands for p in s) / total
    for pts, width in strands:
        rad = Vector((pts[0][0] - cx, pts[0][1] - cy, 0))
        rad = rad.normalized() if rad.length > 1e-5 else Vector((0, -1, 0))
        side = Vector((-rad.y, rad.x, 0)) * 0.5
        left, right = [], []
        n = len(pts)
        for i, p in enumerate(pts):
            w = width * (1 - 0.85 * (i / (n - 1)) ** 1.5)
            left.append(bm.verts.new(Vector(p) + side * w))
            right.append(bm.verts.new(Vector(p) - side * w))
        for i in range(n - 1):
            bm.faces.new((left[i], right[i], right[i + 1], left[i + 1]))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(material)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    vg = ob.vertex_groups.new(name=bone)
    vg.add(list(range(len(me.vertices))), 1.0, "REPLACE")
    ob.parent = rig
    mod = ob.modifiers.new("Armature", "ARMATURE")
    mod.object = rig
    for p in me.polygons:
        p.use_smooth = True
    return ob


def stretch_neck(human, rig, extra: float) -> None:
    """Make the neck `extra` metres longer in the rest pose: meshes and bones above the neck move up, the neck stretches."""
    import mpfb_common as mh
    bake_shape_keys(human)
    nb, hb = rig.data.bones["neck_01"], rig.data.bones["head"]
    # The neck ends at the chin, which is lower than the head bone's joint: find it from the head weights.
    gi = human.vertex_groups["head"].index
    chin = min(v.co.z for v in human.data.vertices if any(g.group == gi and g.weight > 0.6 for g in v.groups))
    z1 = chin - 0.004
    z0 = nb.head_local.z - 0.05

    def f(z: float) -> float:
        if z <= z0:
            return z
        if z < z1:
            return z0 + (z - z0) * (1 + extra / (z1 - z0))
        return z + extra

    for o in mh.objects_of(human):
        if o.type != "MESH":
            continue
        if any(k in o.name.lower() for k in ("suit", "shirt", "pants", "shoe", "dress")):
            continue  # cloth keeps its collar where it was; the longer neck rises out of it
        mw = o.matrix_world.copy()
        inv = mw.inverted()
        for v in o.data.vertices:
            w = mw @ v.co
            k = 1.0
            if w.z < z1:  # below the chin only the neck itself stretches, not the shoulders beside it
                k = min(1.0, max(0.0, 1 - (abs(w.x) - 0.045) / 0.05))
            w.z += (f(w.z) - w.z) * k
            v.co = inv @ w
        print("STRETCHED", o.name, o.parent.name if o.parent else None, len(o.data.vertices))
    # A garment's "Delete.<name>" mask hides the body under it, neck included; the stretched neck must stay.
    neck_idx = [v.index for v in human.data.vertices if v.co.z > z0 - 0.02]
    for mod in human.modifiers:
        if mod.type == "MASK" and mod.name.startswith("Delete.") and mod.vertex_group in human.vertex_groups:
            human.vertex_groups[mod.vertex_group].remove(neck_idx)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for eb in rig.data.edit_bones:
        eb.head.z = f(eb.head.z)
        eb.tail.z = f(eb.tail.z)
    bpy.ops.object.mode_set(mode="OBJECT")


def big_eyes(human, k: float) -> None:
    """Scale each eyeball about its own centre, so black eyes bulge out of the lids."""
    import mpfb_common as mh
    for o in mh.objects_of(human):
        if o.type != "MESH" or "high-poly" not in o.name:
            continue
        for side in (1, -1):
            vs = [v for v in o.data.vertices if v.co.x * side > 0]
            if not vs:
                continue
            c = sum((v.co for v in vs), Vector()) / len(vs)
            for v in vs:
                v.co = c + (v.co - c) * k


def bake_shape_keys(human) -> None:
    """MPFB keeps its macro targets as shape keys; bake the mix in (edits to vertices would be overwritten, and the morphs bloat the GLB)."""
    import mpfb_common as mh
    for o in mh.objects_of(human):
        if o.type == "MESH" and o.data.shape_keys:
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
