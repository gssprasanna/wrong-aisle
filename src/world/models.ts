import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

/**
 * Loads `.glb` models from `public/models/<name>.glb` (built by tools/blender).
 * Returns a fresh clone each call, or null if the file is missing, so callers
 * can keep a code-built placeholder when a model has not been made yet.
 */
const loader = new GLTFLoader();
const cache = new Map<string, Promise<THREE.Group | null>>();

function fetchModel(name: string): Promise<THREE.Group | null> {
  const url = `${import.meta.env.BASE_URL}models/${name}.glb`;
  return loader
    .loadAsync(url)
    .then((gltf) => gltf.scene)
    .catch(() => null);
}

export async function loadModel(name: string): Promise<THREE.Group | null> {
  let p = cache.get(name);
  if (!p) {
    p = fetchModel(name);
    cache.set(name, p);
  }
  const scene = await p;
  return scene ? (scene.clone(true) as THREE.Group) : null;
}
