# Models

Built from scratch by `tools/blender/build_all.py` (Blender 5.3.1, headless) into `public/models/*.glb`.
Load with `loadModel("<name>")` from `src/world/models.ts`. Total size is about 355 KB.

## Rebuild

```
npm run models                                   # all models
PREVIEW_DIR=/tmp/previews npm run models         # also render a PNG per model
```

To build one model: `Blender --background --python tools/blender/build_all.py -- cash_register`.
The script exits non-zero if a model goes over its triangle budget (8k figures, 3k props).
View them all: `npm run dev`, then open `/dev/models.html` (dev only, not in the build).

## Conventions

- Y-up, metres, transforms applied. Origin is at the floor centre of the object.
- Front of every model is glTF **+Z**. A model with `rotation.y = 0` looks toward +Z, so rotate it by `Math.atan2(dx, dz)` to look at a target at offset `(dx, dz)`.
- Flat principled materials named `MAT_*`. No textures.
- Figures keep named parts (`FIG_body`, `FIG_head`, `FIG_arm_up_L`, ...). `shopping_cart`, `mop_bucket` and `cardboard_boxes` are merged per material (`CART_*`, `BUCKET_*`, `BOX_*`) to save draw calls. Other props keep named parts.

| Name | Bytes | Tris | Size (m, W x D x H) | Facing / origin | Use |
|---|---|---|---|---|---|
| figure_stand | 58728 | 656 | 0.54 x 0.27 x 2.02 | faces +Z; feet centre | Tall thin staff figure, head tilted, arms too long (anomaly) |
| figure_reach | 58720 | 656 | 0.51 x 1.21 x 2.02 | faces +Z; right arm (glTF -X side) reaches ~1 m forward | Same figure, reaching |
| ravi_sitting | 55488 | 596 | 0.65 x 1.08 x 0.98 | faces +Z; back touches wall plane at z = -0.27 (wall behind him, on -Z); floor centre | Ravi slumped against a wall, red vest, name tag on chest |
| cash_register | 30224 | 228 | 0.40 x 0.40 x 0.36 | drawer and keys face +Z; base centre | Till on the counter |
| wall_phone | 36504 | 280 | 0.22 x 0.12 x 0.48 | back plate at z = 0, body projects to +Z; origin = plate centre | Mount on a wall, rotate to face the room |
| desk_phone | 263332 | 4564 | 0.26 x 0.21 x 0.093 | keypad faces +Z; base centre; display window at (-0.058, 0.035, 0.026); one 192x256 digit texture on the keys | Shop desk phone (arched handset in two saddles, coiled cord from the left cup) |
| shopping_cart | 59228 | 840 | 0.64 x 0.99 x 0.96 | handle at -Z (rolls toward +Z); floor centre | Cart in aisle |
| wet_floor_sign | 10260 | 72 | 0.30 x 0.36 x 0.59 | mark on the +Z panel; floor centre | Floor sign |
| mop_bucket | 31304 | 388 | 0.50 x 0.87 x 1.20 | wringer at -Z, mop leans at +Z | Janitor prop |
| cardboard_boxes | 15184 | 168 | 1.10 x 0.58 x 0.56 | two stacked at x 0, one open at x +0.55 | Stock clutter |

Note: for `shopping_cart` the handle is at glTF **-Z** (rear), so the cart rolls toward +Z.
For `mop_bucket` the wringer is at -Z (rear) and the mop leans at the +Z side.
Triangle counts are as printed by the build.
