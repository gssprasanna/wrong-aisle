# Wrong Aisle: Escape

A first-person horror game for the browser, built with Three.js.
Night shift at Lucky Mart, a one-floor mini mall. The power dies, three ghosts start to roam, and Ravi, the last night worker, calls you from a locked room at the back. Find the torch, find the key, free Ravi, and escape through the back exit.

See `STORY.md` for the story, `docs/escape-design.md` for the design (the numbers are the spec), and `HLD.md` for the code layout.

## Commands

All tools are installed inside this repo. Nothing is global.

| Task | Command |
|---|---|
| Install | `npm install` |
| Play locally | `npm run dev` |
| Type check | `npm run typecheck` |
| Unit tests | `npm test` |
| Build for itch.io | `npm run build` |
| Make the itch.io zip | `npm run zip` |
| Play the build | `npm run preview` |
| Screenshots of the build | `npm run shots` |
| Rebuild the Blender models | `npm run models` |

`npm run dev` serves the game at http://127.0.0.1:5173.

## Controls

| Key | Action |
|---|---|
| W A S D | Walk (quiet) |
| Shift (hold) | Run (loud, and you tire after 6 s) |
| Mouse | Look |
| F | Torch (once you have found it) |
| E | Open, take, answer, use the keypad, hide, leave hiding |
| Space (hold) | Hold your breath (only while hidden) |
| Esc | Pause |

## How to play

1. The power is out. Find the torch in your desk.
2. Answer the phone. Ravi is locked in a back room.
3. Find the key, free Ravi, and leave through the loading bay (keypad, then the roller door).
4. Each ghost stays in its own area. Leave it and the ghost loses you. Hide with E, hold Space to hold your breath.

## Dev pages (only in `npm run dev`, not in the build)

| Page | URL |
|---|---|
| Listen to every sound | http://127.0.0.1:5173/dev/audio.html |
| See every model | http://127.0.0.1:5173/dev/models.html |

## Testing shortcuts

URL after `http://127.0.0.1:5173/`. Options combine with `&`.

| Want | URL |
|---|---|
| Dev HUD (phase, Ravi's room, key spot) and keys | `?dev=1` |
| Start at a phase | `?dev=1&phase=dark` (`intro`, `waiting`, `dark`, `call`, `hunt`, `freed`, `escaping`) |
| Fix Ravi's room | `?dev=1&phase=hunt&ravi=office` |
| Fix the key spot | `?dev=1&phase=hunt&key=toys-bin` |
| Choose the ghosts | `&ghosts=none` or `&ghosts=clerk,listener` |
| Play one door scare in front of the camera | `?debug=1&dev=1&scare=faceLunge` |
| Freeze that scare at its worst moment | `&scarehold=1` |
| Show one screen | `?ui=menu`, `settings`, `howto`, `pause`, `endings`, `gameover-clerk`, `gameover-listener`, `gameover-mannequin`, `ending-escape`, `ending-alone`, `ghostlabel`, `breath`, `hidden-stall`, `hidden-locker`, `hidden-curtain`, `hidden-counter`, `hidden-desk` |
| Headless camera (no menu) | `?debug=1&x=0&z=8&yaw=0&pitch=-10` |

Scare ids: `faceLunge`, `hangingBody`, `mirrorHands`, `stallBurst`, `ceilingCrawler`, `cornerFigure`, `bodyFall`, `redWriting`, `eyesInDark`.

Docs: story flow `docs/story-flow.md`, sound `docs/audio.md`, models `docs/models.md`.

## Release on itch.io

1. `npm run build`
2. `npm run zip` (makes `wrong-aisle-itch.zip` from the contents of `dist/`)
3. On itch.io: new project, kind **HTML**, upload the zip, tick **This file will be played in the browser**.
4. Embed options: **Click to launch in fullscreen**, viewport 1280 x 720.
