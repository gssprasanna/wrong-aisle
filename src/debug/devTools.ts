import type * as THREE from "three";

/**
 * Dev HUD, only with ?dev=1. H shows or hides it. Other parts add lines with addLine().
 */
export class DevTools {
  private readonly hud: HTMLDivElement;
  private visible = true;
  private readonly lines = new Set<() => string>();

  constructor(
    private readonly camera: THREE.Camera,
    private readonly stats: () => string,
  ) {
    this.hud = document.createElement("div");
    this.hud.style.cssText =
      "position:fixed;left:8px;top:8px;z-index:50;padding:4px 8px;font:12px/1.4 monospace;" +
      "color:#9bd6a0;background:rgba(0,0,0,.55);white-space:pre;pointer-events:none";
    document.body.appendChild(this.hud);

    window.addEventListener("keydown", (e) => {
      if (e.repeat || e.code !== "KeyH") return;
      this.visible = !this.visible;
      this.hud.style.display = this.visible ? "block" : "none";
    });
  }

  /** Add a HUD line (e.g. the story phase or ghost states). */
  addLine(fn: () => string): void {
    this.lines.add(fn);
  }

  /** Call every frame. */
  update(): void {
    if (!this.visible) return;
    const p = this.camera.position;
    this.hud.textContent = [
      `x ${p.x.toFixed(2)} z ${p.z.toFixed(2)}`,
      ...[...this.lines].map((fn) => fn()),
      this.stats(),
    ].join("\n");
  }
}
