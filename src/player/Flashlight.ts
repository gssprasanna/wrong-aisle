import * as THREE from "three";

// A strong LED torch: bright, a clear beam edge, light that carries down a whole aisle.
const ON = 34;
export const TORCH_ANGLE = 0.5;

/** A torch held a little low and to the right of the eyes. F turns it on or off once it is found. */
export class Flashlight {
  readonly light: THREE.SpotLight;
  private on = false;
  private available = false;
  /** Multiplier for flicker effects (ghosts near, scares). 1 = steady. */
  private flickerK = 1;

  constructor(camera: THREE.Camera) {
    this.light = new THREE.SpotLight(0xfff4e0, 0, 30, TORCH_ANGLE, 0.4, 1.25);
    this.light.name = "FLASHLIGHT";
    this.light.position.set(0.18, -0.2, 0);
    this.light.target.position.set(0.05, -0.15, -1);
    camera.add(this.light);
    camera.add(this.light.target);

    window.addEventListener("keydown", (e) => {
      if (e.code === "KeyF" && !e.repeat) this.toggle();
    });
  }

  /** The torch is in a desk drawer at first; F does nothing until it is found. */
  setAvailable(on: boolean, switchOn = on): void {
    this.available = on;
    this.on = on && switchOn;
    this.apply();
  }

  get isAvailable(): boolean {
    return this.available;
  }

  /** Full brightness (dev shots force this). */
  static readonly ON = ON;

  /** True while the beam is on (ghosts see a lit torch from further away). */
  get isOn(): boolean {
    return this.available && this.on;
  }

  /** 0..1 brightness factor for flicker, set every frame by whoever drives it. */
  setFlicker(k: number): void {
    this.flickerK = Math.min(1, Math.max(0, k));
    this.apply();
  }

  /** Called when F is pressed before the torch is found (the story uses it to give a hint). */
  onNoTorch: (() => void) | null = null;

  toggle(): void {
    if (!this.available) {
      this.onNoTorch?.();
      return;
    }
    this.on = !this.on;
    this.apply();
  }

  private apply(): void {
    // Change intensity, not `visible`: a changing light count rebuilds every shader and stutters.
    this.light.intensity = this.isOn ? ON * this.flickerK : 0;
  }
}
