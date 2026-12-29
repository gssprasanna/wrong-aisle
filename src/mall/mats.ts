import * as THREE from "three";
import { productMaterial } from "../world/productTextures";
import {
  asphaltTexture, carpetTexture, ceilingTexture, concreteTexture, corrugatedTexture, glowTex, smallTileTexture,
  staticTexture, tvTexture, vinylTexture, wallTexture,
} from "./paint";
import { SignAtlas } from "./signs";

/** A material whose emissive strength follows the light level (power cut = 0). */
export interface Emissive {
  mat: THREE.MeshStandardMaterial;
  base: number;
}

const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);

/** Every material of the mall, made once. Textures are null in Node (no canvas) and the flat colours remain. */
export function createMats() {
  const w = wallTexture();
  const wall = std({ map: w, vertexColors: true, roughness: 0.92 });
  const fence = std({ map: corrugatedTexture(), vertexColors: true, roughness: 0.7, metalness: 0.4 });
  fence.map?.repeat.set(1, 1);
  const ceiling = std({ map: ceilingTexture(), color: 0xaaa8a0, roughness: 1 });

  const floors = {
    hall: std({ map: vinylTexture(), roughness: 0.55, metalness: 0.05, vertexColors: true }),
    tile: std({ map: smallTileTexture(), roughness: 0.35, vertexColors: true }),
    concrete: std({ map: concreteTexture(), roughness: 0.85, vertexColors: true }),
    cold: std({ map: concreteTexture("#8a9298"), roughness: 0.6, vertexColors: true }),
    lino: std({ map: vinylTexture("#8a7a5a", "#7c6e50"), roughness: 0.6, vertexColors: true }),
    carpet: std({ map: carpetTexture(), roughness: 1, vertexColors: true }),
    yard: std({ map: asphaltTexture(), roughness: 0.25, metalness: 0.1, vertexColors: true }),
  };

  const vc = std({ vertexColors: true, roughness: 0.75 });
  const metal = std({ vertexColors: true, roughness: 0.4, metalness: 0.65 });
  const cloth = std({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
  const atlas = productMaterial();

  const signs = new SignAtlas();
  const sign = std({ map: signs.texture, roughness: 0.6, vertexColors: true });

  // Emissive things: they dim with the light level.
  const emissives: Emissive[] = [];
  const emit = (color: number, base: number, extra: THREE.MeshStandardMaterialParameters = {}) => {
    const m = std({ color: 0x222222, emissive: color, emissiveIntensity: base, roughness: 0.5, ...extra });
    emissives.push({ mat: m, base });
    return m;
  };
  const panel = emit(0xeef2e0, 2.2);
  const panelFlicker = emit(0xeef2e0, 2.2);
  const freezerGlow = emit(0xcfeaff, 1.6, { vertexColors: true });
  const tv = emit(0xffffff, 1.0, { emissiveMap: tvTexture(), color: 0x080808 });
  const crtStatic = staticTexture();
  if (crtStatic) crtStatic.repeat.set(1, 1);
  const crt = emit(0xffffff, 0.9, { emissiveMap: crtStatic, color: 0x060606 });
  const lamp = emit(0xfff0c8, 2.0);

  // Always on, even after the power cut. fog: false so they stay visible from far down the hall.
  const exit = new THREE.MeshBasicMaterial({ map: signs.texture, fog: false, vertexColors: true });
  const glowMap = glowTex("255,40,30");
  const exitGlow = new THREE.MeshBasicMaterial({
    map: glowMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0.55,
  });

  const glass = std({ color: 0xaaccdd, transparent: true, opacity: 0.18, roughness: 0.05, metalness: 0.2, depthWrite: false, side: THREE.DoubleSide });
  const mirror = std({ color: 0x20262a, roughness: 0.04, metalness: 0.9 });
  const rollerMap = corrugatedTexture("#707478");
  if (rollerMap) rollerMap.repeat.set(6, 2);
  const roller = std({ map: rollerMap, roughness: 0.55, metalness: 0.5, color: 0xcfd2d4 });
  const strip = std({ color: 0xdfe8ec, transparent: true, opacity: 0.45, roughness: 0.3, side: THREE.DoubleSide, depthWrite: false });

  return { wall, fence, ceiling, floors, vc, metal, cloth, atlas, sign, signs, exit, exitGlow, glass, mirror, roller, strip, panel, panelFlicker, freezerGlow, tv, crt, crtStatic, lamp, emissives, glowMap };
}

export type Mats = ReturnType<typeof createMats>;
