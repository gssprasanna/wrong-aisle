import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";

/**
 * Rigged people and ghosts made with MPFB in Blender (tools/blender/make_*.py -> public/models/<group>/<name>.glb).
 * Shared by the story (Mr. Anand, Ravi), the ghosts and the door scares. Each GLB is loaded once and cloned.
 *
 * MPFB exports every material as alpha BLEND, which breaks depth sorting in three (the face shows through the
 * hair, the inner mouth through the face). fixMaterials() makes skin and cloth opaque, hair and brows cut-out,
 * and keeps only glass lenses see-through.
 */

export interface Character {
  /** Add this to the scene. Feet at y 0, facing +Z, metres. */
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  /** Baked Blender actions by name (e.g. "walk", "idle"), ready to play. */
  actions: Map<string, THREE.AnimationAction>;
  /** Bones by name (MPFB game_engine rig: "head", "neck_01", "upperarm_l", "thigh_r", ...). */
  bones: Map<string, THREE.Bone>;
  /** Every mesh, so callers can tint or fade them (materials are per clone). */
  meshes: THREE.Mesh[];
  dispose(): void;
}

const loader = new GLTFLoader();
const cache = new Map<string, Promise<GLTF | null>>();

const CUTOUT = /decal|hair|short0|long0|bob0|afro|braid|ponytail|brow|lash/i;
const GLASS = /lens|glass(?!es_frame)|opticals/i;

export function fixMaterials(root: THREE.Object3D): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshes.push(mesh);
    mesh.frustumCulled = false; // skinned bounds do not follow the pose; a culled arm pops out of view
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const fixed = list.map((src) => {
      const m = (src as THREE.MeshStandardMaterial).clone();
      const key = `${mesh.name} ${m.name}`;
      const cut = CUTOUT.test(key);
      const glass = !cut && GLASS.test(key) && m.opacity < 1;
      m.transparent = glass;
      m.depthWrite = !glass;
      m.alphaTest = cut ? 0.5 : 0;
      m.side = cut ? THREE.DoubleSide : THREE.FrontSide;
      m.needsUpdate = true;
      return m;
    });
    mesh.material = Array.isArray(mesh.material) ? fixed : fixed[0];
  });
  return meshes;
}

/** Load (once) and clone a character. Resolves null if the file is missing, so callers can fall back. */
export async function loadCharacter(url: string): Promise<Character | null> {
  let p = cache.get(url);
  if (!p) {
    p = loader.loadAsync(url).catch(() => null);
    cache.set(url, p);
  }
  const gltf = await p;
  if (!gltf) return null;
  const root = cloneSkinned(gltf.scene);
  const meshes = fixMaterials(root);
  const mixer = new THREE.AnimationMixer(root);
  const actions = new Map<string, THREE.AnimationAction>();
  for (const clip of gltf.animations) actions.set(clip.name, mixer.clipAction(clip));
  const bones = new Map<string, THREE.Bone>();
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone) bones.set(o.name, o as THREE.Bone);
  });
  return {
    root,
    mixer,
    actions,
    bones,
    meshes,
    dispose() {
      mixer.stopAllAction();
      root.removeFromParent();
      for (const m of meshes) {
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) mat.dispose(); // clones only; textures and geometry stay shared in the cache
      }
    },
  };
}

/** Start loading a character early (e.g. on the menu) so it is ready when the story needs it. */
export function preloadCharacter(url: string): void {
  void loadCharacter(url).then((c) => c?.dispose());
}

/** URL of a character GLB under public/models. */
export const characterUrl = (group: string, name: string): string =>
  `${import.meta.env.BASE_URL}models/${group}/${name}.glb`;
