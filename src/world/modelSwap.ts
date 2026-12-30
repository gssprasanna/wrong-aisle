import * as THREE from "three";
import { loadModel } from "./models";

/** Models used in the game, loaded once at start so later swaps are instant. */
export const GAME_MODELS = [
  "cash_register",
  "wall_phone",
  "desk_phone",
  "shopping_cart",
  "wet_floor_sign",
  "figure_stand",
  "ravi_sitting",
] as const;

export function preloadModels(): void {
  for (const name of GAME_MODELS) void loadModel(name);
}

export interface ModelPlacement {
  position?: readonly [number, number, number];
  rotY?: number;
  scale?: number;
}

/**
 * Show a Blender model in place of a code-built placeholder.
 * The model is added next to the placeholder (same parent) and the placeholder is hidden.
 * The placeholder keeps its name and still works as a ray target, because Three.js
 * raycasts ignore `visible`. If the model file is missing, the placeholder stays.
 */
export function swapInModel(
  placeholder: THREE.Object3D,
  model: string,
  place: ModelPlacement = {},
  alsoHide: readonly THREE.Object3D[] = [],
): void {
  void loadModel(model).then((m) => {
    const parent = placeholder.parent;
    if (!m || !parent) return;
    m.name = `${placeholder.name}_model`;
    if (place.position) m.position.set(...place.position);
    m.rotation.y = place.rotY ?? 0;
    if (place.scale) m.scale.setScalar(place.scale);
    parent.add(m);
    placeholder.visible = false;
    for (const o of alsoHide) o.visible = false;
  });
}
