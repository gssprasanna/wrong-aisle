# Story flow (code)

Design and numbers: `docs/escape-design.md`. This page says where the flow lives in code.

## Files (`src/story/`)

| File | Job |
|---|---|
| `EscapeStory.ts` | The whole flow, intro to endings. `new EscapeStory(game, ui, ghosts)`. |
| `flow.ts` | Pure: random picks (Ravi's room, key spot, torch drawer), what a dev start phase has already done, caption time. |
| `follower.ts` | Pure: Ravi's breadcrumb trail (`TrailFollower`) and `stepToward`. |
| `timers.ts` | `StoryClock`: waits that only move while the game runs (pause and notes freeze them). |
| `npcs.ts`, `people.ts` | Mr. Anand and Ravi: procedural models, walk cycle, following, hiding, being taken. |
| `lines.ts` | Everything said, and the drawer junk. |
| `scares/*` | One class per door scare, `ScarePlayer`, `ScarePool`. |
| `audioSetup.ts`, `audioSeam.ts` | Hooks the ambience and ghost sounds to the world. See `docs/audio.md`. |

## Phases

`intro`, `waiting`, `dark`, `call`, `hunt`, `freed`, `escaping`, `over`. Each change emits `phase {phase}`.

| Phase | Starts | Ends |
|---|---|---|
| intro | on load | the owner is out and the shutter is locked |
| waiting | | 8 s of story time |
| dark | `lights:level 0`, power-cut sound | torch picked up (`torch:found`) |
| call | phone rings | line dead; ghosts spawn |
| hunt | key placed, doors registered | Ravi's door opened (`door:open`) |
| freed | Ravi stumbles out, tells the code, follows | keypad used |
| escaping | code typed; roller door opens (noise 30 m, `ghosts.alert`) | player passes `BACK_EXIT.outZ`: `ending` |
| over | ending, or `caught` | |

## Events

Emitted: `phase`, `lights:level`, `drawer:open`, `torch:found`, `phone:ring`, `phone:answered`, `key:found`, `door:open`, `door:locked`, `nav:changed`, `noise`, `scare`, `ravi:taken`, `ending`, `sfx`.
Consumed: `hide:enter`, `hide:exit`, `caught`.

## Ravi

He follows the player's trail 1.5 m behind (`TrailFollower`), runs up to 3.4 m/s to catch up, stops when you stop, and is pushed out of walls with `resolveCircle`. When you hide he walks next to the hiding spot and crouches. A ghost within 1 m of him (and you not hidden) takes him: `ravi:taken`, a scream, and he is dragged out of sight. The keypad also works without him; he tells you the code.

## Scares

`ScarePool` gives each wrong door one scare on its first opening, with no repeats in a run (room favourites are preferred). `ScarePlayer` runs a scare on its own animation frames, so a frozen game still animates it. A scare is a pure function of its time `t`, so `&scarehold=1` shows the same picture at any frame rate.

To add a scare: a class extending `Scare` in `src/story/scares/`, one line in `FACTORIES` (`scares/index.ts`).

## Dev start

`&phase=<phase>` does everything before that phase instantly: shutter closed, lights off, torch in hand, call over, ghosts spawned, key taken, Ravi's door open and Ravi right behind you (from `freed`). `&ravi=<roomId>` and `&key=<spotId>` fix the random picks.
