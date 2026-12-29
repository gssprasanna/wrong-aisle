"""Scratch explorer for W-G: prints world-space structure of an MPFB human after baking shape keys."""
import bpy
import mpfb_common as mh
from mathutils import Vector

mh.clear_scene()
human, rig = mh.make_human(
    mh.macro(gender=1.0, age=0.6, muscle=0.0, weight=0.0, proportions=0.5, height=0.75),
    skin="naim_abbassi_zombie_skin",
    assets=[("eyes", "high-poly"), ("teeth", "teeth_base"), ("tongue", "tongue01"), ("clothes", "male_casualsuit01"), ("clothes", "shoes01")],
)
for o in mh.objects_of(human):
    print("SK", o.name, o.data.shape_keys is not None and len(o.data.shape_keys.key_blocks), [m.type for m in o.modifiers])
dg = bpy.context.evaluated_depsgraph_get()
for o in mh.objects_of(human):
    for m in o.modifiers:
        if m.type == "MASK":
            m.show_viewport = False
dg = bpy.context.evaluated_depsgraph_get()
for o in mh.objects_of(human):
    ev = o.evaluated_get(dg)
    me = ev.to_mesh()
    ws = [o.matrix_world @ v.co for v in me.vertices]
    print("EVAL", o.name, len(ws), [round(min(w[i] for w in ws), 3) for i in range(3)], [round(max(w[i] for w in ws), 3) for i in range(3)])
    ev.to_mesh_clear()
