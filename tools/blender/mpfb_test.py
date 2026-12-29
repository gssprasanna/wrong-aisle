"""Smoke test for mpfb_common: one dressed human with a short idle clip. Output path is the first argument."""
import mpfb_common as mh

mh.clear_scene()
human, rig = mh.make_human(
    mh.macro(gender=1.0, age=0.85, weight=0.62, asian=0.75, caucasian=0.2, african=0.05),
    skin="middleage_asian_male",
    assets=[("eyes", "high-poly"), ("eyebrows", "eyebrow001"), ("hair", "short02"),
            ("clothes", "mindfront_knitted_sweater_01"), ("clothes", "toigo_wool_pants"), ("clothes", "shoes01")],
)
mh.add_action(rig, "idle", {
    "upperarm_l": [(1, (0, 0, -62)), (24, (0, 0, -60))],
    "upperarm_r": [(1, (0, 0, 62)), (24, (0, 0, 60))],
    "head": [(1, (0, 0, 0)), (24, (4, 0, 0))],
})
mh.export_glb(human, rig, mh.args()[0])
