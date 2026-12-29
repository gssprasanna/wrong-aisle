# Wrong Aisle: Escape. High-level design

The game design (flow, ghosts, numbers) is in `docs/escape-design.md`. This page is the code layout.

## Goal

| Item | Target |
|---|---|
| Game | First-person 3D horror, one floor, browser only |
| Play time | 15 to 25 minutes |
| Platform | Desktop browsers (Chrome, Edge, Firefox) |
| Backend | None |
| Release | itch.io HTML5, under 50 MB |
| Frame rate | 60 fps on a mid-range laptop, under about 150 draw calls and 300k triangles |

Out of scope: phones, controllers, online features.

## Tech stack

All packages are installed in the repo (`npm install`), nothing global.

| Need | Pick |
|---|---|
| Language, build | TypeScript, Vite |
| 3D | Three.js, PointerLockControls |
| Post effects | `postprocessing` (grain, vignette, tone mapping) |
| Sound | Web Audio synthesised in code, Three.js AudioListener and PositionalAudio |
| Models | Blender Python scripts in `tools/blender/`, exported as `.glb` |
| Textures | Canvas, in code |
| Save | localStorage (settings, endings found) |
| Tests | Vitest for pure logic |

## Parts

```
main.ts
  Game          frame loop, renderer, camera, player, flashlight, interaction prompt, event bus
  MallWorld     the map built from src/mall/layout.ts (doors, desk, keypad, shutter)
  GhostSystem   the three ghosts, senses, navigation, kill scenes
  EscapeStory   the story flow, Ravi, door scares
  AudioManager  all sound, driven by bus events and wireAudio
  setupUI       menus, captions, prompts, overlays
```

Parts do not import each other's internals. They share:

| Contract | File |
|---|---|
| Map as data | `src/mall/layout.ts` |
| Types and phases | `src/game/contracts.ts` |
| Event bus (every event is listed) | `src/game/events.ts` |
| One owner of the E prompt | `src/game/interact.ts` |
| World, ghost and UI interfaces | `src/mall/types.ts`, `src/ghosts/types.ts`, `src/ui/types.ts` |

## Folders

| Folder | Holds |
|---|---|
| `src/story/` | Flow, Ravi and the owner, scares, audio wiring (`docs/story-flow.md`) |
| `src/audio/` | Synth and AudioManager (`docs/audio.md`) |
| `src/ui/` | Menus, HUD, hiding frames, ghost label, endings, game over |
| `src/save/` | SaveManager (old saves with removed endings load clean) |
| `src/debug/` | URL options and the dev HUD |
| `tests/` | Vitest tests, no DOM and no WebGL |

## Testing

`npm test` runs the pure logic: map data, story picks, scare pool, follower trail, every synthesised sound (length, no NaN, peak, loop seams), saves. Visual checks use `npm run shots` and the dev URLs in `README.md`. Sound, pointer lock and mouse look cannot be checked headless.
