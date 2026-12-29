# Wrong Aisle: Escape (one-floor mall) — design

This replaces the old Exit-8 style loop. The old version is backed up outside the repo in
`~/Development/wrong-aisle-loop-version-backup.tgz` (read it for ideas or code, never restore it).

## Pitch

Night shift at **Lucky Mart**, a one-floor mini mall. The last night worker, **Ravi**, went
missing yesterday. You are **Sam**, the new guy. The power dies, ghosts start to roam, and Ravi
calls you from a locked room at the back. Find the key, free Ravi, escape through the back exit.

## Flow (phases)

| Phase | What happens | Ends when |
|---|---|---|
| `intro` | Full lights. The owner, **Mr. Anand**, stands in front of your desk and talks (captions + mumble sound). "Ravi didn't come home last night. The police found nothing." "Thanks for taking the shift so fast." "Lock up at six. Don't go in the back rooms." He walks out through the front shutter. The shutter rolls down and locks with a clank. | owner gone |
| `waiting` | About 8 s of quiet. Only the light hum. You can walk around. | timer |
| `dark` | Power cut: a deep thunk, every light dies, only red EXIT signs glow. Caption: "Power cut. Find the torch. It's in your desk." The torch (F) does nothing yet. Desk has 3 drawers (E to open). The torch is in one (random). The others hold junk (receipts, a photo of Ravi). | torch picked up |
| `call` | Phone on the desk rings at once. E to answer. Ravi (crackly line, captions): "Hello? You're the new guy? Listen. They locked me in a room at the back." "I can't get out. The key is somewhere in the store." "Please find it. And don't let them see you." "If they come, hide. Hold your breath." The line dies. | call over |
| `hunt` | Ghosts spawn and roam their zones. Find the key (random spot). Back-room doors open with E. Every door except Ravi's gives a one-time scare, a different one each time. Ravi's door is the only locked door: "Locked." with knocks from inside. With the key: unlock. | Ravi's door unlocked |
| `freed` | Ravi stumbles out: "You came... The back exit. Loading bay. The code is 4-1-7-9. If anything happens to me, use it." Ravi follows you (walks behind, stops when you stop). | at keypad |
| `escaping` | E at the keypad: Ravi types the code (beeps), or you do if Ravi was taken. The roller door rises slowly (6 s, loud). All ghosts hear it and come. Walk out. | outside |
| `over` | Ending screen, or game over. | — |

Endings (`EndingId`): `escape` (you and Ravi get out), `alone` (a ghost took Ravi on the way; you get out alone).
Caught by a ghost at any time = game over (a kill scene, then SHIFT OVER, with Restart and Menu).

## Controls

WASD walk, Shift run (limited), mouse look, F torch, E interact / hide / leave hiding,
**hold Space = hold breath** (only while hidden), Esc pause.

## Ghosts

All three roam from the start of `hunt`. Each stays in its own zone. If the player leaves a
ghost's zone, that ghost stops chasing and walks back to its patrol. The name shows at the
top of the screen only while you can see that ghost (in view, not behind a wall or shelf, in range).

| Kind | Name on screen | Zone | Senses | Speed (m/s) patrol / chase |
|---|---|---|---|---|
| `clerk` | THE NIGHT CLERK | aisles + front area | sight: 70° cone, 12 m if your torch is on, 5 m if off. Hears running within 8 m | 1.1 / 2.7 |
| `listener` | THE LISTENER | back walkway + back rooms | blind. Hears noise (see below). Goes to the last noise spot, sniffs 4 s, gives up | 1.0 / 3.2 |
| `mannequin` | THE MANNEQUIN | clothes area + fitting rooms | moves only when not on your screen (or when your view of it is blocked). Frozen while seen | 0 / 3.8 (only unseen) |

Player speeds: walk 1.7, run 3.0. Stamina: 6 s of running, then exhausted until 50 % back;
refill 1 s per 1.5 s of not running. Exhausted = loud panting.

Noise (`noise` event, radius in metres): walk step 3, run step 10, panting 6, door open 9,
drawer 4, key pickup jingle 6, gasp after holding breath too long 8, keypad + roller door 30.

Catch: a ghost within 0.9 m of the player (and not hidden, or pulling you out) = caught.

### Kill scenes (gory horror, about 2.5 s, then fade and SHIFT OVER)

| Kind | Scene |
|---|---|
| clerk | grabs your face, its dead torch flares in your eyes, you fall, it drags you by the ankle into the dark aisle |
| listener | leaps from the dark, its jaw opens over the screen, crunch, screen goes red, you fall sideways, blood runs down the screen |
| mannequin | you blink and it is in your face, hands on your neck, sharp crack, view snaps sideways, its head tilts the same way |

Game over text: "The Night Clerk took you." / "The Listener found you." / "The Mannequin got you."

## Hiding

Hide spots: 3 toilet stalls, 2 staff lockers, 4 fitting rooms (curtains), under 4 checkouts,
under your desk. E near one: the camera moves inside (limited look), E again to leave.
While hidden: hold Space to hold breath (max 5 s, heart gets louder). Let go after more than
4 s, or run out of breath = a gasp (noise 8). A ghost within 4 m of a hidden player who is
not holding breath hears breathing and searches that spot (pulls you out = caught).
If a ghost SAW you go in, it comes to the spot and pulls you out.
The mannequin cannot see a hidden player.

## Warning signs a ghost is near

Lights near a ghost flicker (they are mostly off anyway: the red EXIT signs and your torch
flicker). Torch flickers when a ghost is within 8 m. Small sounds (hums, creaks) fade to silence
when a ghost is within 10 m. Each ghost has its own sound: clerk = shuffling steps + jangling keys,
listener = wet clicking, mannequin = plastic creak (only while it moves). Heartbeat while chased.

## Door scares (wrong rooms)

Opening any back-room door except Ravi's plays one scare from a pool, no repeats in a run,
each only on the first opening of that door. 1-2 s, a stinger, never deadly. Pool ideas:
face lunge (the pale woman from the old Jumpscare.ts), hanging body swinging into the torch,
hands slamming the mirror from the inside, stall door bursting open with a scream, crawler
running across the ceiling, a figure in the corner that vanishes when the torch flickers,
a body falling out of the door at you, red writing "HE IS ALREADY HERE" lit for a moment.

## Sound direction

Silence is the base. No music, no constant drones. Light hum only very near lights (before the
power cut), freezer hum only close up. Rare far creaks (every 60-120 s). The scary sounds come
from ghosts and scares.

## Map

See `src/mall/layout.ts` (data). Rough plan, front at the bottom (+Z):

```
z=-16 +-------+-------+-------+-------+-------+-------+--------+
      |Loading| Staff |Toilets|Storage|Office |Securi-| Cold   |
      | bay   | room  |       |       |       | ty    | room   |
z=-9  +--d----+---d---+---d---+---d---+---d---+---d---+---d----+
      |  back walkway                                          |
      |Frz| Food | Drinks | Home | Toys | Tech |  Clothes  |FIT|
      |Frz| aisle| aisle  | aisle| aisle| aisle|  racks    |RMS|
      |  front walkway                                         |
z=9   |  [chk]  [chk]      [ YOUR DESK ]      [chk]  [chk]     |
z=16  +-------------------[ front shutter ]--------------------+
     x=-22                                                  x=22
```

Ravi's room is random each run (one of the back rooms except the loading bay).
The key spot is random each run (never inside Ravi's room).

## Dev URL options

`?debug=1&x=&z=&yaw=&pitch=` camera, no menu, no pointer lock.
`?dev=1` dev HUD + keys. `&phase=intro|waiting|dark|call|hunt|freed|escaping` start at that phase.
`&ravi=<roomId>` and `&key=<keySpotId>` fix the random picks. `&ghosts=none` or `&ghosts=clerk,listener`.
`?ui=menu|settings|howto|pause|gameover-clerk|gameover-listener|gameover-mannequin|ending-escape|ending-alone` screens.

## Ownership (who builds what)

| Part | Folder / files | Owner |
|---|---|---|
| Layout data, contracts, events, interact registry, Game.ts, main.ts | `src/mall/layout.ts`, `src/game/*`, `src/main.ts` | lead |
| World building | `src/mall/*` (not layout.ts), `src/world/*` | W-A world |
| Ghosts, perception, nav, kill scenes, player stamina / hide / breath | `src/ghosts/*`, `src/player/Player.ts` | W-B ghosts |
| Story flow, scares, audio, UI, saves, dev tools | `src/story/*`, `src/audio/*`, `src/ui/*`, `src/save/*`, `src/debug/*`, `index.html` | W-C story |
