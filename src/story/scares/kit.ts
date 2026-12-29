import * as THREE from "three";
import { buildPerson, type Person, type PersonSpec } from "../people";
import { characterUrl, loadCharacter, preloadCharacter, type Character } from "../../world/character";

/** Pieces shared by several scares. */
export const paleMat = (color = 0x9a9e95) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.85, emissive: 0x151915, emissiveIntensity: 1 });

/** A dead-looking person: grey skin, rotten clothes. */
export function buildCorpse(shirt = 0x3b4038, height = 1.72, extra: Partial<PersonSpec> = {}): Person {
  const spec: PersonSpec = { skin: 0xa4a89e, hair: 0x0a0908, shirt, trousers: 0x2b2d32, shoes: 0x0e0e0e, height, glow: 0x1c1e1b, ...extra };
  return buildPerson(spec);
}

/** A long-fingered pale hand reaching along +Z, palm at the origin. */
export function buildHand(skin: THREE.Material): THREE.Group {
  const h = new THREE.Group();
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 0.1), skin);
  h.add(palm);
  for (let f = 0; f < 5; f++) {
    const len = f === 0 ? 0.07 : 0.11;
    const finger = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.012, len), skin);
    finger.position.set((f - 2) * 0.021, 0, 0.05 + len / 2 - (f === 0 ? 0.02 : 0));
    finger.rotation.y = (f - 2) * 0.12;
    h.add(finger);
  }
  const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.5, 8), skin);
  wrist.rotation.x = Math.PI / 2;
  wrist.position.z = -0.27;
  h.add(wrist);
  return h;
}

/** The scare figures made with MPFB (tools/blender/make_scares.py), by file name under public/models/scares. */
export const SCARE_MODELS = ["pale_woman", "hanging_man", "fall_body", "ceiling_crawler", "tall_figure"] as const;
export type ScareModel = (typeof SCARE_MODELS)[number];

/** Start loading every scare figure (the scares appear mid-game; this keeps them from popping in late). */
export function preloadScareModels(): void {
  for (const m of SCARE_MODELS) preloadCharacter(characterUrl("scares", m));
}

/**
 * Load a figure and add it to `host`. Resolves with it, or null when the GLB is missing or broken, so the caller
 * keeps its procedural fallback. The torch is the only light in these rooms, so the texture also glows a little
 * (as the old figures did): a figure in total darkness would not read.
 */
export async function attachModel(name: ScareModel, host: THREE.Object3D, glow = 0.16): Promise<Character | null> {
  const c = await loadCharacter(characterUrl("scares", name));
  if (!c) return null;
  for (const mesh of c.meshes) {
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats as THREE.MeshStandardMaterial[]) {
      if (m.map && !m.transparent) {
        m.emissive.setHex(0xffffff);
        m.emissiveMap = m.map;
        m.emissiveIntensity = glow;
      }
    }
  }
  host.add(c.root);
  return c;
}

/**
 * Pose a figure as a pure function of time: each entry is `clip name -> seconds into it` (clamped, or wrapped when
 * `loop`) and every other clip gets weight 0. `weights` blends several clips (default 1 for the named ones).
 */
export function poseModel(c: Character, clips: Record<string, number>, weights: Record<string, number> = {}, loop = false): void {
  for (const [name, a] of c.actions) {
    const at = clips[name];
    const w = at === undefined ? 0 : (weights[name] ?? 1);
    a.enabled = true;
    if (!a.isRunning()) a.play();
    a.paused = true;
    a.setEffectiveWeight(w);
    if (at !== undefined) {
      const d = a.getClip().duration;
      a.time = loop ? ((at % d) + d) % d : Math.min(Math.max(at, 0), d);
    }
  }
  c.mixer.update(0);
}

export function clipLength(c: Character, name: string): number {
  return c.actions.get(name)?.getClip().duration ?? 0;
}

export { canvasTexture } from "../canvas";
