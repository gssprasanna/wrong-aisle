import type * as THREE from "three";

/** Something the player can use with E while looking at it. */
export interface Interactable {
  /** Mesh or group the crosshair must touch. */
  object: THREE.Object3D;
  /** Prompt such as "[E] Open drawer", or null when it cannot be used right now (then it is skipped). */
  prompt(): string | null;
  use(): void;
  /** Reach in metres (default 2). */
  maxDist?: number;
}

/** While set (e.g. hidden in a locker), it owns the prompt and E, whatever the player looks at. */
export interface InteractOverride {
  prompt: string | null;
  use(): void;
}

export interface InteractPlayer {
  lookingAt(objects: readonly THREE.Object3D[], maxDist?: number): THREE.Object3D | null;
  onInteract(fn: () => void): () => void;
}

/**
 * One owner for the E prompt, so drawers, doors, hide spots and the phone never fight over it.
 * Parts register what they own; update() picks what the crosshair is on.
 */
export class Interactions {
  private readonly items = new Set<Interactable>();
  private current: Interactable | null = null;
  private override: InteractOverride | null = null;
  private enabled = true;
  private shown: string | null = null;

  constructor(
    private readonly player: InteractPlayer,
    private readonly setPrompt: (text: string | null) => void,
  ) {
    player.onInteract(() => this.press());
  }

  add(item: Interactable): () => void {
    this.items.add(item);
    return () => {
      this.items.delete(item);
      if (this.current === item) this.current = null;
    };
  }

  setOverride(o: InteractOverride | null): void {
    this.override = o;
  }

  /** Off during cutscenes and kill scenes. */
  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) this.show(null);
  }

  /** Call every frame while playing. */
  update(): void {
    if (!this.enabled) return;
    if (this.override) {
      this.current = null;
      this.show(this.override.prompt);
      return;
    }
    this.current = this.pick();
    this.show(this.current?.prompt() ?? null);
  }

  private pick(): Interactable | null {
    // Group by reach so one raycast per distinct reach is enough (almost always one).
    const byReach = new Map<number, Interactable[]>();
    for (const it of this.items) {
      if (it.prompt() === null) continue;
      const d = it.maxDist ?? 2;
      byReach.set(d, [...(byReach.get(d) ?? []), it]);
    }
    let best: Interactable | null = null;
    for (const [reach, list] of byReach) {
      const hit = this.player.lookingAt(list.map((i) => i.object), reach);
      if (hit) best = list.find((i) => i.object === hit) ?? best;
    }
    return best;
  }

  private press(): void {
    if (!this.enabled) return;
    if (this.override) this.override.use();
    else if (this.current && this.current.prompt() !== null) this.current.use();
  }

  private show(text: string | null): void {
    if (text === this.shown) return;
    this.shown = text;
    this.setPrompt(text);
  }
}
