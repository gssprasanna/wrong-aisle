# Characters with MPFB

People and ghosts are made with [MPFB](https://extensions.blender.org/add-ons/mpfb/) 2.0.18 (GPL, the add-on only;
nothing of it ships) and MakeHuman asset packs (CC0, a few CC-BY, see `CREDITS.md`). Everything lives inside the repo,
git-ignored, in `tools/blender/mpfb/`.

## One-time setup

| Step | Command |
|---|---|
| Add-on zip | `curl -L -o tools/blender/mpfb/mpfb-2.0.18.zip "https://extensions.blender.org/download/sha256:c075b3e9b94b8e5556a5f03f4653602d02ea306de08126e8f55ed6dee28a2dad/add-on-mpfb-v2.0.18.zip"` |
| Install into the repo folder | `BLENDER_USER_RESOURCES=$PWD/tools/blender/mpfb/user /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --command extension install-file -r user_default --enable tools/blender/mpfb/mpfb-2.0.18.zip` |
| Asset packs | Download from [makehumancommunity.org asset packs](https://static.makehumancommunity.org/assets/assetpacks.html) into `tools/blender/mpfb/packs/` |
| Unpack them | `for z in tools/blender/mpfb/packs/*.zip; do unzip -qo $z -d tools/blender/mpfb/user/extensions/.user/user_default/mpfb/data; done` |

Packs used: makehuman_system_assets, skins02, skins03, shirts01, shirts02 (CC-BY), pants01, shoes01, hair01,
hair02 (CC-BY), glasses01, dress01, eyebrows01.

## Make and check models

| Task | Command |
|---|---|
| Run a character script | `tools/blender/run-mpfb.sh tools/blender/<script>.py [args]` |
| Smoke test | `tools/blender/run-mpfb.sh tools/blender/mpfb_test.py /tmp/test.glb` |
| Look at a GLB as the game loads it | `ROOT=$PWD OUT=<dir> PORT=4220 SHOTS='[["a","models/people/owner.glb","&d=5&y=0.9"]]' node tools/model-shot.mjs` |

`dev/poc.html` options: `d` camera distance, `y` look height, `r` turn (radians), `anim` + `t` pose an action at a
time, `dark=1` torch-only lighting like the game after the power cut.

Shared code: `tools/blender/mpfb_common.py` (make, rig, dress, bake actions, export) and `src/world/character.ts`
(load, clone, material fix, AnimationMixer).
