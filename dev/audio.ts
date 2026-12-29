// Manual listening page. Served by `npm run dev` at /dev/audio.html; not part of the build.
import * as THREE from "three";
import { AudioManager, ONE_SHOT_KINDS, type LoopKind, type LoopHandle, type OneShotKind } from "../src/audio/AudioManager";
import { EventBus } from "../src/game/events";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const bus = new EventBus();
const camera = new THREE.PerspectiveCamera();
const scene = new THREE.Scene();
scene.add(camera);
const audio = new AudioManager(camera, bus);
audio.setMasterVolume(0.8);

const status = $("status");
$("unlock").onclick = async () => {
  const t0 = performance.now();
  status.textContent = "building...";
  await audio.unlock();
  status.textContent = `ready (unlock + build ${Math.round(performance.now() - t0)} ms)`;
};

const sourceX = () => Number(($<HTMLInputElement>("x")).value);
$<HTMLInputElement>("vol").oninput = (e) => audio.setMasterVolume(Number((e.target as HTMLInputElement).value));

function button(parent: string, label: string, onClick: (b: HTMLButtonElement) => void): void {
  const b = document.createElement("button");
  b.textContent = label;
  b.onclick = () => onClick(b);
  $(parent).append(b);
}

// Loops sit 2 m in front of the camera (-z); the slider moves them left/right.
const loopKinds: LoopKind[] = ["lightHum", "freezerHum", "phoneRing", "rain", "heartbeat", "pant", "clerkLoop", "listenerLoop", "mannequinLoop"];
const anchors: THREE.Object3D[] = [];
for (const kind of loopKinds) {
  const anchor = new THREE.Object3D();
  anchor.position.set(0, 0, -2);
  scene.add(anchor);
  anchors.push(anchor);
  const h: LoopHandle = audio.attachLoop(anchor, kind, { autoplay: false });
  button("loops", kind, (b) => {
    const on = !b.classList.contains("on");
    b.classList.toggle("on", on);
    if (on) h.play();
    else h.stop();
  });
}
$<HTMLInputElement>("x").oninput = () => {
  anchors.forEach((a) => a.position.x = sourceX());
  scene.updateMatrixWorld(true);
};

const shots: OneShotKind[] = ONE_SHOT_KINDS.filter((k) => k !== "footstep");
for (const k of shots) {
  button("shots", k, () => audio.play(k));
  button("shotsAt", k, () => audio.playAt(k, new THREE.Vector3(sourceX(), 0, -2)));
}

const events: [string, () => void][] = [
  ["player:step walk", () => bus.emit("player:step", { speed: 2.5 })],
  ["player:step run", () => bus.emit("player:step", { speed: 5 })],
  ["phone:ring on (needs phoneRing attached)", () => bus.emit("phone:ring", { on: true })],
  ["phone:ring off", () => bus.emit("phone:ring", { on: false })],
  ["scare 1", () => bus.emit("scare", { id: "dev", strength: 1 })],
  ["scare 2", () => bus.emit("scare", { id: "dev", strength: 2 })],
  ["scare 3", () => bus.emit("scare", { id: "dev", strength: 3 })],
  ["ghost:chase clerk on (heartbeat)", () => bus.emit("ghost:chase", { kind: "clerk", on: true })],
  ["ghost:chase clerk off", () => bus.emit("ghost:chase", { kind: "clerk", on: false })],
  ["player:exhausted on (panting)", () => bus.emit("player:exhausted", { on: true })],
  ["player:exhausted off", () => bus.emit("player:exhausted", { on: false })],
  ["breath hold (muffle)", () => bus.emit("breath", { holding: true })],
  ["breath release with gasp", () => bus.emit("breath", { holding: false, gasp: true })],
  ["ending escape (fades everything; reload to reset)", () => bus.emit("ending", { id: "escape" })],
  ["pause on", () => bus.emit("pause", { paused: true })],
  ["pause off", () => bus.emit("pause", { paused: false })],
];
for (const [label, fn] of events) button("events", label, fn);
