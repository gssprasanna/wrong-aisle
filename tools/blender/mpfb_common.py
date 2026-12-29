"""
Shared helpers for making rigged characters with MPFB (MakeHuman for Blender) and exporting game GLBs.

MPFB and its CC0 asset packs live inside the repo, git-ignored, in tools/blender/mpfb/ (setup: tools/blender/MPFB.md).
Run any script that imports this with tools/blender/run-mpfb.sh <script.py> [args], which points Blender at that folder.

Typical use:

    import mpfb_common as mh
    mh.clear_scene()
    human, rig = mh.make_human(MACRO, skin="middleage_asian_male",
                               assets=[("eyes", "high-poly"), ("hair", "short02"), ("clothes", "toigo_wool_pants")])
    mh.add_action(rig, "idle", {...})          # optional baked animations
    mh.export_glb(human, rig, "public/models/people/owner.glb")

The game loads these with src/world/character.ts (which also fixes MPFB's all-BLEND materials).
Rig: MPFB "game_engine" (bones: Root, pelvis, spine_01..03, neck_01, head, clavicle_l/r, upperarm_l/r, lowerarm_l/r,
hand_l/r, fingers, thigh_l/r, calf_l/r, foot_l/r, ball_l/r).
"""

import math
import os
import sys

import addon_utils
import bpy

addon_utils.enable("bl_ext.user_default.mpfb", default_set=True)
from bl_ext.user_default.mpfb.services.exportservice import ExportService  # noqa: E402
from bl_ext.user_default.mpfb.services.humanservice import HumanService  # noqa: E402
from bl_ext.user_default.mpfb.services.locationservice import LocationService  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DATA = LocationService.get_user_data()

# Asset packs we use and their licence (CREDITS.md must list every CC-BY asset that ships).
CC_BY_PACKS = {"hair02", "shirts02", "suits03"}


def args() -> list[str]:
    """Script arguments after Blender's own (everything after `--`)."""
    return sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def clear_scene() -> None:
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.actions, bpy.data.armatures):
        for block in list(coll):
            if block.users == 0:
                coll.remove(block)


def macro(gender=0.5, age=0.5, muscle=0.5, weight=0.5, proportions=0.5, height=0.5,
          asian=0.33, caucasian=0.33, african=0.33) -> dict:
    """MPFB macro sliders, all 0..1. age 0.5 is about 25 years, 1.0 about 90; gender 1.0 is male."""
    return {
        "gender": gender, "age": age, "muscle": muscle, "weight": weight, "proportions": proportions,
        "height": height, "cupsize": 0.5, "firmness": 0.5,
        "race": {"asian": asian, "caucasian": caucasian, "african": african},
    }


def asset_path(kind: str, name: str) -> str:
    """kind: clothes, hair, eyes, eyebrows, eyelashes, teeth, tongue, proxymeshes."""
    return os.path.join(DATA, kind, name, name + ".mhclo")


_TYPES = {"clothes": "Clothes", "hair": "Hair", "eyes": "Eyes", "eyebrows": "Eyebrows",
          "eyelashes": "Eyelashes", "teeth": "Teeth", "tongue": "Tongue"}


def make_human(macro_dict: dict, skin: str | None = None, assets=(), rig: str = "game_engine"):
    """Create, rig and dress a human. Returns (basemesh, armature). Missing assets are reported and skipped."""
    human = HumanService.create_human(macro_detail_dict=macro_dict, feet_on_ground=True, scale=0.1)
    armature = HumanService.add_builtin_rig(human, rig, import_weights=True)
    if skin:
        mhmat = os.path.join(DATA, "skins", skin, skin + ".mhmat")
        if os.path.exists(mhmat):
            HumanService.set_character_skin(mhmat, human, skin_type="GAMEENGINE")
        else:
            print("MISSING skin", mhmat)
    for kind, name in assets:
        p = asset_path(kind, name)
        if not os.path.exists(p):
            print("MISSING", p)
            continue
        HumanService.add_mhclo_asset(p, human, asset_type=_TYPES.get(kind, "Clothes"), subdiv_levels=0,
                                     material_type="GAMEENGINE")
    return human, armature


def objects_of(human) -> list:
    """The basemesh and every mesh dressed on it (clothes, hair, eyes...)."""
    root = human.parent or human
    out = [root] + [c for c in root.children_recursive]
    return [o for o in out if o.type == "MESH"]


def image_of(material, socket="Base Color"):
    """The image feeding a Principled BSDF socket, or None (to recolour or paint textures)."""
    if not material.node_tree:
        return None
    for node in material.node_tree.nodes:
        if node.type == "BSDF_PRINCIPLED":
            for link in node.inputs[socket].links:
                if link.from_node.type == "TEX_IMAGE":
                    return link.from_node.image
    return None


def add_action(armature, name: str, keys: dict, fps: int = 24, loop: bool = True) -> bpy.types.Action:
    """
    Bake a simple bone animation. keys = {bone: [(frame, (x, y, z) euler degrees), ...]}; rotations are local to the
    bone's rest pose. With loop=True the first key is repeated at the end so the cycle closes.
    The action is pushed to an NLA track so the glTF exporter writes it as its own clip named `name`.
    """
    bpy.context.view_layer.objects.active = armature
    armature.animation_data_create()
    action = bpy.data.actions.new(name)
    armature.animation_data.action = action
    last = max(f for frames in keys.values() for f, _ in frames)
    for bone_name, frames in keys.items():
        pb = armature.pose.bones.get(bone_name)
        if pb is None:
            print("MISSING bone", bone_name)
            continue
        pb.rotation_mode = "XYZ"
        seq = list(frames) + ([(last + (frames[1][0] - frames[0][0] if len(frames) > 1 else 1), frames[0][1])]
                              if loop else [])
        for f, (x, y, z) in seq:
            pb.rotation_euler = (math.radians(x), math.radians(y), math.radians(z))
            pb.keyframe_insert("rotation_euler", frame=f)
    for pb in armature.pose.bones:
        pb.rotation_euler = (0, 0, 0)
    track = armature.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, int(action.frame_range[0]), action)
    armature.animation_data.action = None
    bpy.context.scene.render.fps = fps
    return action


def shrink_images(max_px: int = 1024) -> None:
    for img in bpy.data.images:
        if img.size[0] > max_px:
            img.scale(max_px, max(1, int(max_px * img.size[1] / img.size[0])))


def export_glb(human, armature, out_path: str, max_texture: int = 1024, animations: bool = True) -> int:
    """Bake masks and remove helper geometry, shrink textures, export a skinned GLB (WebP textures). Returns bytes."""
    ExportService.bake_modifiers_remove_helpers(human, bake_masks=True, remove_helpers=True)
    shrink_images(max_texture)
    out = os.path.join(ROOT, out_path) if not os.path.isabs(out_path) else out_path
    os.makedirs(os.path.dirname(out), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects_of(human) + [armature]:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out, export_format="GLB", use_selection=True, export_skins=True, export_apply=True,
        export_yup=True, export_image_format="WEBP", export_image_quality=80,
        export_animations=animations, export_animation_mode="NLA_TRACKS", export_force_sampling=True,
    )
    size = os.path.getsize(out)
    print("EXPORTED", out_path, f"{size / 1e6:.2f} MB")
    return size
