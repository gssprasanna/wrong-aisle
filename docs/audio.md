# Audio

All sound is synthesised with Web Audio. No audio files. **Silence is the base**: no music, no constant drones.

## Files

| File | Job |
|---|---|
| `src/audio/dsp.ts` | Pure helpers (filters, noise, mixing). |
| `src/audio/synth.ts` | Registry `SOUNDS` plus the base sounds. |
| `src/audio/synthVoice.ts` | Voices (mumble, radio, scream), breathing, heartbeat. |
| `src/audio/synthFx.ts` | World sounds, ghost loops, kill-scene sounds. |
| `src/audio/AudioManager.ts` | Plays them; reacts to events. |
| `src/story/audioSetup.ts` | `wireAudio(game, audio)`: ambience emitters, `sfx` routing. `attachGhostSounds` hangs loops on ghosts. |
| `src/story/audioSeam.ts` | Pure: where each ambient sound can be heard. |

Every buffer is built once on unlock (`BUILD_ORDER` in AudioManager). Listen by hand with `npm run dev` and `/dev/audio.html`.

## Ambience (all local)

| Sound | Heard |
|---|---|
| Light hum | within 1.5 to 6 m of 6 lamps, only while lights > 0 |
| Freezer hum | within 1.2 to 5 m of the west freezer wall |
| Rain | near the front shutter and the loading bay / yard |
| Far creaks | one every 60 to 120 s, 9 to 18 m away, quiet |

When a ghost is within 10 m (`ghost:near`), all of these fade to silence (`audio.ambient`).

## Sounds a ghost plays through `sfx`

`grab`, `crunch`, `neckCrack`, `drag`, `bodyFall`, `screech`. Any non-loop name in `SOUNDS` works with `bus.emit("sfx", { kind, position? })`.

## Events AudioManager reacts to

| Event | Sound |
|---|---|
| `player:step` | footstep, 4 variants |
| `phone:ring` / `phone:answered` | phone loop on / off |
| `scare` | stinger 1, 2 or 3 |
| `ghost:near` | ambience fades below 10 m |
| `ghost:chase` | heartbeat while any chase is on |
| `player:exhausted` | panting |
| `breath` | holding: muffled thump, the world goes dull, heartbeat; release with gasp: `gasp` |
| `caught` | ambience and body sounds cut, a low stinger |
| `ending` | ending sting, everything else fades over 2.5 s |
| `pause` | context suspended |

## Sound kinds

Loops: `lightHum`, `freezerHum`, `rain`, `phoneRing`, `heartbeat`, `pant`, `clerkLoop`, `listenerLoop`, `mannequinLoop`.
One-shots: `footstep`, `door`, `paper`, `flicker`, `stinger1`, `stinger2`, `stinger3`, `metalThud`, `shelfCreak`, `doorSlam`, `ownerMumble`, `raviVoice`, `radioVoice`, `muffledHelp`, `lineDead`, `powerCut`, `shutterRoll`, `shutterClank`, `drawerSlide`, `keyJingle`, `doorCreak`, `knock`, `keypadBeep`, `rollerDoor`, `breathHold`, `gasp`, `raviScream`, `grab`, `crunch`, `neckCrack`, `drag`, `bodyFall`, `screech`, `endEscape`, `endAlone`.

Ghost loops (`clerkLoop`: shuffle and keys, `listenerLoop`: wet clicks, `mannequinLoop`: plastic creak) play only while that ghost moves (`ghosts.moving(kind)`).
