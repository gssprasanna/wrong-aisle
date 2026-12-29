import * as THREE from "three";
import { PHASES, type GhostKind, type NoiseKind, type Phase } from "../game/contracts";
import type { Game } from "../game/Game";
import type { Interactable } from "../game/interact";
import type { GhostSystemApi } from "../ghosts/types";
import {
  BACK_EXIT, DESK, HIDE_SPOTS, OWNER, ROOMS, doorRect, roomById, type KeySpotSpec, type RoomId, type RoomSpec,
} from "../mall/layout";
import type { GameUI } from "../ui/types";
import { attachGhostSounds } from "./audioSetup";
import { pickKeySpot, pickRaviRoom, pickTorchDrawer, captionSeconds, startState } from "./flow";
import {
  CALL_LINES, DRAWER_JUNK, FREED_LINES, HELP_CAPTION, HELP_LINE, KEYPAD_CODE, KEY_CAPTION, LOCKED_CAPTION, OWNER_LINES, OWNER_NAME,
  NO_TORCH_HERE, NO_TORCH_LAST, NO_TORCH_YET, POWER_CUT_CAPTION, RAVI_NAME, TAKEN_CAPTION, TORCH_CAPTION,
} from "./lines";
import { Owner, Ravi, modelYaw } from "./npcs";
import { SCARE_IDS, ScarePlayer, ScarePool, doorAnchor } from "./scares";
import { speech, type Speaker } from "./speech";
import { voiceLines, type VoiceStyle } from "./voiceLines";
import { StoryClock } from "./timers";

const WAIT_SECONDS = 8;
const DEFAULT_GHOSTS: readonly GhostKind[] = ["clerk", "listener", "mannequin"];
/** A ghost this close (m) to Ravi takes him. */
const TAKE_DIST = 1;
/** Ravi types the code only when he is this close (m) to the keypad. */
const RAVI_NEAR = 5;

const doorWorld = (room: RoomSpec): { x: number; z: number } => {
  const r = doorRect(room);
  return { x: room.door.x, z: (r.z0 + r.z1) / 2 };
};

/**
 * The whole story from the intro to both endings (docs/escape-design.md, "Flow"). It only talks to the
 * other parts through the Game interfaces, the event bus and the ghost system API.
 *
 * Time is story time (StoryClock): it moves only while the game runs, so pause and notes freeze it.
 */
export class EscapeStory {
  private phase: Phase = "intro";
  private readonly clock = new StoryClock();
  private readonly raviRoom: RoomId;
  private readonly keySpot: KeySpotSpec;
  private readonly torchDrawer: number;
  private readonly scares: ScarePlayer;
  private readonly pool = new ScarePool(SCARE_IDS);
  private readonly kinds: readonly GhostKind[];
  private owner: Owner | null = null;
  private ravi: Ravi | null = null;
  private hasKey = false;
  private hidden = false;
  private backOpen = false;
  private over = false;
  private knocking = false;
  /** The player skipped Mr. Anand's talk. */
  private introSkipped = false;
  /** The look-down at the desk after the power cut, while it plays. */
  private deskLook: { t0: number; from: { yaw: number; pitch: number }; to: { yaw: number; pitch: number } } | null = null;
  private readonly unregister = new Set<() => void>();
  private readonly openedDoors = new Set<string>();
  private torchResolve: (() => void) | null = null;
  private freedResolve: (() => void) | null = null;
  private answerResolve: (() => void) | null = null;

  constructor(
    readonly game: Game,
    readonly ui: GameUI,
    readonly ghosts: GhostSystemApi,
  ) {
    const dev = game.devOptions;
    this.raviRoom = pickRaviRoom(Math.random, dev.ravi);
    this.keySpot = pickKeySpot(this.raviRoom, Math.random, dev.key);
    this.torchDrawer = pickTorchDrawer(Math.random);
    this.kinds = dev.ghosts ?? DEFAULT_GHOSTS;
    this.scares = new ScarePlayer(game);

    attachGhostSounds(game, ghosts);
    game.onUpdate((dt) => this.update(dt));
    // Dev only: lets screenshot scripts reach the story (never present in normal play).
    if (dev.keys) Object.assign(window as unknown as Record<string, unknown>, { __story: this });
    const bus = game.bus;
    bus.on("hide:enter", ({ id }) => {
      this.hidden = true;
      const spot = HIDE_SPOTS.find((s) => s.id === id);
      if (spot) this.ravi?.hideNear(spot.enter);
    });
    bus.on("hide:exit", () => {
      this.hidden = false;
      this.ravi?.unhide();
    });
    bus.on("caught", () => this.finishRun());
    // Spoken lines run on the wall clock: hold them with the pause menu, cut them when the run ends.
    bus.on("pause", ({ paused }) => speech.pause(paused));
    bus.on("ending", () => {
      speech.stop();
      voiceLines.stop();
    });
    game.devTools?.addLine(() => `phase ${this.phase}  ravi ${this.raviRoom}${this.ravi ? ` (${this.ravi.state})` : ""}  key ${this.keySpot.id}${this.hasKey ? " (taken)" : ""}`);

    if (dev.scare) this.runScareDev(dev.scare, dev.scareHold === true);
    else void this.run(dev.phase);
  }

  // ------------------------------------------------------------------ small helpers

  private setPhase(p: Phase): void {
    this.phase = p;
    this.game.bus.emit("phase", { phase: p });
  }

  private sfx(kind: string, at?: readonly [number, number, number]): void {
    this.game.bus.emit("sfx", { kind, position: at });
  }

  private noise(x: number, z: number, radius: number, kind: NoiseKind): void {
    this.game.bus.emit("noise", { x, z, radius, kind });
  }

  private add(it: Interactable): () => void {
    const off = this.game.interactions.add(it);
    const once = () => {
      off();
      this.unregister.delete(once);
    };
    this.unregister.add(once);
    return once;
  }

  private objectPos(o: THREE.Object3D): [number, number, number] {
    const v = o.getWorldPosition(new THREE.Vector3());
    return [v.x, v.y, v.z];
  }

  /**
   * A line of dialogue: the caption plus the line spoken in English by the browser's voice. Without a
   * speech voice it falls back to the mumble sound (repeated for long lines) and the time to read it.
   */
  private async say(text: string, who: string | undefined, voice: string, at?: readonly [number, number, number]): Promise<void> {
    const secs = captionSeconds(text);
    // 1) The recorded line (natural voice), 2) the browser's voice, 3) the mumble sound.
    const style: VoiceStyle | null = voice === "radioVoice" ? "phone" : voice === "ownerMumble" || voice === "raviVoice" ? "near" : null;
    const dur = style ? voiceLines.duration(text) : null;
    if (style && dur !== null) {
      this.ui.caption(text, Math.max(secs, dur + 1.5), who);
      // Story time caps the wait, so a pause freezes both and a lost "ended" event cannot hang the story.
      await Promise.race([voiceLines.play(text, style, at), this.clock.wait(dur + 1)]);
      await this.clock.wait(0.25); // a natural breath between lines, not a stage pause
      return;
    }
    const speaker: Speaker | null = voice === "ownerMumble" ? "owner" : voice === "raviVoice" || voice === "radioVoice" ? "ravi" : null;
    if (speaker && speech.available) {
      this.ui.caption(text, secs + 3, who);
      await Promise.all([speech.speak(text, speaker, secs + 4, voice === "radioVoice"), this.clock.wait(Math.min(1.2, secs))]);
      await this.clock.wait(0.35);
      return;
    }
    this.ui.caption(text, secs, who);
    const bursts = Math.max(1, Math.round(secs / 1.8));
    for (let i = 0; i < bursts; i++) {
      this.sfx(voice, at);
      await this.clock.wait(secs / bursts);
    }
    await this.clock.wait(0.3);
  }

  private get playerPos(): { x: number; z: number } {
    const p = this.game.camera.position;
    return { x: p.x, z: p.z };
  }

  // ------------------------------------------------------------------ the flow

  private async run(start: Phase | undefined): Promise<void> {
    const { game } = this;
    const s = startState(start);
    const from = PHASES.indexOf(start ?? "intro");
    game.flashlight.setAvailable(s.torchFound);
    game.bus.emit("lights:level", { level: s.dark ? 0 : 1 });
    if (s.ownerGone) void game.world.closeShutter();

    if (from <= 0) await this.intro();
    if (from <= 1) await this.waiting();
    if (from <= 2) await this.dark();
    if (from <= 3) await this.call();
    if (from <= 4) await this.hunt();
    else this.devArrive(start!);
    if (this.over) return;
    if (from <= 5) await this.freed(from === 5);
    this.registerKeypad();
    if (start === "escaping") this.setPhase("escaping");
  }

  /** intro: full lights, Mr. Anand talks, then leaves through the front shutter, which locks behind him. */
  private async intro(): Promise<void> {
    this.setPhase("intro");
    const owner = new Owner(this.game.scene);
    this.owner = owner;
    owner.place(OWNER.start.x, OWNER.start.z, modelYaw(OWNER.start.yawDeg));
    const mouth = (): [number, number, number] => [owner.x, 1.6, owner.z];
    this.introSkipped = await this.skippable(async (alive) => {
      await this.clock.wait(0.8);
      for (const line of OWNER_LINES) {
        if (!alive()) return;
        await this.say(line, OWNER_NAME, "ownerMumble", mouth());
      }
      if (!alive()) return;
      await new Promise<void>((done) => owner.walk(OWNER.exitPath, done));
    });
    // Skipped: he is simply gone, and the shutter comes down as usual.
    owner.dispose();
    this.owner = null;
    const sh = OWNER.exitPath[OWNER.exitPath.length - 1];
    this.sfx("shutterRoll", [sh.x, 2, 16]);
    await this.game.world.closeShutter();
    this.sfx("shutterClank", [sh.x, 0.5, 16]);
  }

  private async waiting(): Promise<void> {
    this.setPhase("waiting");
    // A player who skipped the talk wants to get going: a short beat instead of the long quiet.
    await this.clock.wait(this.introSkipped ? 2 : WAIT_SECONDS);
  }

  /**
   * Run a talking scene with the Skip button up. Skip cuts the voice and the caption at once and
   * resolves true; `alive()` turns false so the scene stops at its next line.
   */
  private skippable(body: (alive: () => boolean) => Promise<void>): Promise<boolean> {
    let skipped = false;
    return new Promise((resolve) => {
      this.ui.setSkip(() => {
        skipped = true;
        voiceLines.stop();
        speech.stop();
        this.ui.caption("", 0.01);
        resolve(true);
      });
      void body(() => !skipped && !this.over).then(() => {
        if (skipped) return;
        this.ui.setSkip(null);
        resolve(false);
      });
    });
  }

  /** dark: the power dies. Search the desk drawers for the torch. Resolves when it is in your hand. */
  private async dark(): Promise<void> {
    this.setPhase("dark");
    {
      this.game.bus.emit("lights:level", { level: 0 });
      this.sfx("powerCut");
      this.ui.caption(POWER_CUT_CAPTION, 6);
    }
    this.game.world.placeTorch(this.torchDrawer);
    // Look down at the desk, as anyone would when the lights die: the glowing drawer handles come into view.
    this.lookAtDesk();
    // F before the torch is found: say where it is instead of doing nothing.
    this.game.flashlight.onNoTorch = () => this.ui.caption(NO_TORCH_YET, 4);
    const found = new Promise<void>((done) => (this.torchResolve = done));
    let junk = 0;
    const opened = new Set<number>();
    for (let i = 0; i < 3; i++) {
      const hasTorch = i === this.torchDrawer;
      const junkNote = hasTorch ? null : DRAWER_JUNK[junk++ % DRAWER_JUNK.length];
      this.add({
        object: this.game.world.drawerObject(i),
        prompt: () => (opened.has(i) ? null : "[E] Open drawer"),
        use: () => {
          opened.add(i);
          const at = DESK.drawers[i];
          this.game.world.openDrawer(i);
          this.sfx("drawerSlide", at);
          this.game.bus.emit("drawer:open", { index: i, hasTorch });
          this.noise(at[0], at[2], 4, "drawer");
          if (hasTorch) {
            this.game.world.removeTorch();
            this.game.flashlight.onNoTorch = null;
            this.game.flashlight.setAvailable(true);
            this.game.bus.emit("torch:found", {});
            this.ui.caption(TORCH_CAPTION, 5);
            this.torchResolve?.();
          } else if (junkNote) {
            this.ui.showNote(junkNote.title, junkNote.body);
            // The caption sits under the note, so it is still there when the note closes.
            const left = 3 - opened.size;
            this.ui.caption(left === 1 ? NO_TORCH_LAST : NO_TORCH_HERE, 7);
          }
        },
      });
    }
    await found;
    await this.clock.wait(1.5);
  }

  /** call: the phone rings at once. Ravi's crackly voice, then the line dies and the ghosts come out. */
  private async call(): Promise<void> {
    this.setPhase("call");
    const phone = this.game.world.phoneObject();
    this.game.bus.emit("phone:ring", { on: true });
    const answered = new Promise<void>((done) => (this.answerResolve = done));
    const off = this.add({
      object: phone,
      prompt: () => "[E] Answer",
      use: () => this.answerResolve?.(),
    });
    await answered;
    off();
    this.game.bus.emit("phone:ring", { on: false });
    this.game.bus.emit("phone:answered", {});
    const at = (): [number, number, number] => [DESK.phone[0], DESK.phone[1], DESK.phone[2]];
    await this.skippable(async (alive) => {
      for (const line of CALL_LINES) {
        if (!alive()) return;
        await this.say(line, RAVI_NAME, "radioVoice", at());
      }
    });
    this.sfx("lineDead", at());
    await this.clock.wait(1.0);
  }

  /** hunt: ghosts roam, find the key, wrong doors give a scare, Ravi's door is locked. Resolves when it opens. */
  private async hunt(): Promise<void> {
    this.setPhase("hunt");
    this.ghosts.spawn(this.kinds);
    this.placeKey();
    this.registerDoors();
    await new Promise<void>((done) => (this.freedResolve = done));
  }

  private placeKey(): void {
    const obj = this.game.world.placeKey(this.keySpot.id);
    this.add({
      object: obj,
      prompt: () => (this.hasKey ? null : "[E] Take key"),
      maxDist: 2.2,
      use: () => {
        this.hasKey = true;
        this.game.world.removeKey();
        const [x, , z] = this.keySpot.position;
        this.sfx("keyJingle", this.keySpot.position);
        this.noise(x, z, 6, "key");
        this.game.bus.emit("key:found", { spotId: this.keySpot.id });
        this.ui.caption(KEY_CAPTION, 4);
      },
    });
  }

  private registerDoors(): void {
    for (const room of ROOMS) {
      const id = room.door.id;
      const isRavi = room.id === this.raviRoom;
      this.add({
        object: this.game.world.doorObject(id),
        prompt: () => {
          if (this.game.world.isDoorOpen(id) || this.openedDoors.has(id)) return null;
          if (isRavi && !this.hasKey) return LOCKED_CAPTION;
          return isRavi ? "[E] Unlock" : "[E] Open";
        },
        use: () => (isRavi && !this.hasKey ? void this.knockLocked(room) : void this.openDoor(room, isRavi)),
      });
    }
  }

  private async knockLocked(room: RoomSpec): Promise<void> {
    const at = doorWorld(room);
    this.game.bus.emit("door:locked", { id: room.door.id });
    if (this.knocking) return;
    this.knocking = true;
    const pos: [number, number, number] = [at.x, 1.2, at.z - 0.4];
    this.sfx("knock", pos);
    await this.clock.wait(1.6);
    if (voiceLines.duration(HELP_LINE) !== null) void voiceLines.play(HELP_LINE, "muffled", pos);
    else this.sfx("muffledHelp", pos);
    this.ui.caption(HELP_CAPTION, 3);
    await this.clock.wait(1.4);
    this.knocking = false;
  }

  private async openDoor(room: RoomSpec, isRavi: boolean): Promise<void> {
    const id = room.door.id;
    const at = doorWorld(room);
    this.openedDoors.add(id);
    if (isRavi) this.sfx("door", [at.x, 1.2, at.z]); // the lock turns
    this.game.world.openDoor(id);
    this.game.bus.emit("nav:changed", { id });
    this.sfx("doorCreak", [at.x, 1.2, at.z]);
    this.noise(at.x, at.z, 9, "door");
    this.game.bus.emit("door:open", { id });
    if (isRavi) {
      this.freedResolve?.();
      return;
    }
    const scare = this.pool.next(id, room.id);
    if (!scare) return;
    await this.clock.wait(0.35);
    await this.scares.play(scare, doorAnchor(at.x, at.z));
  }

  /** freed: Ravi stumbles out, tells you the code, and follows you. */
  private async freed(arrived: boolean): Promise<void> {
    this.setPhase("freed");
    if (!arrived) {
      const room = roomById(this.raviRoom);
      const at = doorWorld(room);
      const ravi = this.spawnRavi(at.x, at.z - 2.4, 0);
      ravi.stumbleTo(at.x, at.z + 0.9);
      await this.clock.wait(1.8);
      const mouth = (): [number, number, number] => [ravi.x, 1.6, ravi.z];
      for (const line of FREED_LINES) await this.say(line, RAVI_NAME, "raviVoice", mouth());
      ravi.follow();
    }
  }

  private spawnRavi(x: number, z: number, yaw: number): Ravi {
    const ravi = new Ravi(this.game.scene, this.game.world.colliders);
    ravi.place(x, z, yaw);
    this.ravi = ravi;
    return ravi;
  }

  /** Everything before `phase` is already done (dev `&phase=`). Ravi stands right behind the player. */
  private devArrive(phase: Phase): void {
    const s = startState(phase);
    this.hasKey = s.keyTaken;
    this.ghosts.spawn(this.kinds);
    this.registerDoors();
    this.game.world.openDoor(roomById(this.raviRoom).door.id);
    this.openedDoors.add(roomById(this.raviRoom).door.id);
    const p = this.playerPos;
    this.spawnRavi(p.x, p.z + 1.5, 0).follow();
  }

  private registerKeypad(): void {
    if (this.over) return;
    const pad = this.game.world.keypadObject();
    let used = false;
    this.add({
      object: pad,
      prompt: () => (used ? null : "[E] Keypad"),
      maxDist: 2.2,
      use: () => {
        used = true;
        void this.escape(pad);
      },
    });
  }

  /** escaping: the code is typed, the roller door rises (loud: every ghost comes). Walk out past BACK_EXIT.outZ. */
  private async escape(pad: THREE.Object3D): Promise<void> {
    this.setPhase("escaping");
    const at = this.objectPos(pad);
    const ravi = this.ravi;
    const raviTypes = ravi !== null && ravi.alive && ravi.distanceTo(at[0], at[2]) < RAVI_NEAR;
    this.ui.caption(raviTypes ? "4... 1... 7... 9..." : KEYPAD_CODE, 2.4, raviTypes ? RAVI_NAME : undefined);
    if (raviTypes) ravi!.typing = true;
    for (let i = 0; i < 4; i++) {
      this.sfx("keypadBeep", at);
      await this.clock.wait(0.45);
    }
    this.sfx("keypadBeep", at);
    if (raviTypes) ravi!.typing = false;
    this.noise(at[0], at[2], 30, "keypad");
    this.sfx("rollerDoor", [(BACK_EXIT.rect.x0 + BACK_EXIT.rect.x1) / 2, 1.5, BACK_EXIT.rect.z1]);
    this.noise(at[0], at[2], 30, "roller");
    this.ghosts.alert(at[0], at[2]);
    void this.game.world.openBackExit().then(() => {
      this.backOpen = true;
      this.game.bus.emit("nav:changed", { id: BACK_EXIT.id });
    });
  }

  // ------------------------------------------------------------------ per frame

  /** Turn the view down to the middle drawer over about a second (only when standing at the desk). */
  private lookAtDesk(): void {
    const cam = this.game.camera.position;
    const [dx, dy, dz] = [DESK.drawers[1][0] - cam.x, DESK.drawers[1][1] + 0.1 - cam.y, DESK.drawers[1][2] - cam.z];
    const flat = Math.hypot(dx, dz);
    if (flat > 2.5) return;
    const e = new THREE.Euler().setFromQuaternion(this.game.camera.quaternion, "YXZ");
    this.deskLook = {
      t0: performance.now(),
      from: { yaw: e.y, pitch: e.x },
      to: { yaw: Math.atan2(-dx, -dz), pitch: Math.max(-1.2, Math.atan2(dy, Math.max(0.2, flat))) },
    };
  }

  // Wall-clock time: a short camera move should take the same time however slow the frames are.
  private updateDeskLook(): void {
    const l = this.deskLook;
    if (!l) return;
    const t = Math.min(1, (performance.now() - l.t0) / 900);
    const k = t * t * (3 - 2 * t);
    const dYaw = Math.atan2(Math.sin(l.to.yaw - l.from.yaw), Math.cos(l.to.yaw - l.from.yaw));
    this.game.camera.rotation.set(l.from.pitch + (l.to.pitch - l.from.pitch) * k, l.from.yaw + dYaw * k, 0, "YXZ");
    if (t >= 1) this.deskLook = null;
  }

  private update(frameDt: number): void {
    const dt = frameDt * (this.game.devOptions.storySpeed ?? 1);
    this.clock.tick(dt);
    this.updateDeskLook();
    // Mr. Anand looks at you while he talks (his model turns its head, within a natural range).
    const cam = this.game.camera.position;
    this.owner?.update(dt, this.clock.time, { x: cam.x, y: cam.y, z: cam.z });
    if (this.over) return;
    const p = this.playerPos;
    const ravi = this.ravi;
    if (ravi) {
      ravi.update(dt, p);
      if (!this.hidden && ravi.alive && (this.phase === "freed" || this.phase === "escaping")) this.checkRaviTaken(ravi);
    }
    if (this.phase === "escaping" && this.backOpen && p.z < BACK_EXIT.outZ) this.end();
  }

  /** A ghost within TAKE_DIST of Ravi takes him (not while you hide: they ignore him then). */
  private checkRaviTaken(ravi: Ravi): void {
    for (const g of this.ghosts.ghosts) {
      if (Math.hypot(g.x - ravi.x, g.z - ravi.z) > TAKE_DIST) continue;
      ravi.takeAway({ x: g.x, z: g.z });
      this.sfx("raviScream", [ravi.x, 1.5, ravi.z]);
      this.game.bus.emit("ravi:taken", { by: g.kind });
      this.ui.caption(TAKEN_CAPTION, 2.5);
      return;
    }
  }

  private end(): void {
    const alive = this.ravi?.alive ?? false;
    this.ghosts.stop();
    this.game.bus.emit("ending", { id: alive ? "escape" : "alone" });
    this.finishRun();
  }

  private finishRun(): void {
    speech.stop();
    voiceLines.stop();
    if (this.over) return;
    this.over = true;
    this.setPhase("over");
    for (const off of [...this.unregister]) off();
  }

  // ------------------------------------------------------------------ dev

  /**
   * `&scare=<id>`: the real thing. Lights off, torch on, the player stands on the back walkway in front
   * of DOOR_storage (or the room in `&scaredoor=<roomId>`), the door opens, and the scare plays where it
   * would in the game, 2.2 m inside the room.
   */
  private runScareDev(id: string, hold: boolean): void {
    const room = ROOMS.find((r) => r.id === new URLSearchParams(window.location.search).get("scaredoor")) ?? roomById("storage");
    const at = doorWorld(room);
    this.game.flashlight.setAvailable(true);
    this.game.bus.emit("lights:level", { level: 0 });
    this.game.player.place(at.x, at.z + 1.6, 0);
    window.setTimeout(() => {
      this.game.world.openDoor(room.door.id);
      this.game.bus.emit("nav:changed", { id: room.door.id });
    }, 300);
    window.setTimeout(() => void this.scares.play(id, doorAnchor(at.x, at.z), hold), 1800);
  }
}
