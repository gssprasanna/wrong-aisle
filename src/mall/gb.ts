import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { box, boxMM, paint } from "../world/geo";

export { box, boxMM, paint };

/** Collects geometry per material, then turns each material's list into ONE merged mesh (one draw call). */
export class Collect {
  private readonly map = new Map<THREE.Material, THREE.BufferGeometry[]>();

  add(mat: THREE.Material, ...geos: THREE.BufferGeometry[]): void {
    let list = this.map.get(mat);
    if (!list) this.map.set(mat, (list = []));
    list.push(...geos);
  }

  /** Merge each material's parts into a mesh named `${name}_${i}` under `parent`. */
  build(parent: THREE.Object3D, name: string): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    let i = 0;
    for (const [mat, list] of this.map) {
      if (list.length === 0) continue;
      const mesh = new THREE.Mesh(mergeNormalized(list), mat);
      mesh.name = `${name}_${i++}`;
      parent.add(mesh);
      out.push(mesh);
    }
    this.map.clear();
    return out;
  }
}

/** Merge geometries that may differ in index and extra attributes: keep position, normal, uv, color. */
export function mergeNormalized(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const parts = list.map((g) => {
    const h = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(h.attributes)) if (!["position", "normal", "uv", "color"].includes(k)) h.deleteAttribute(k);
    const n = h.getAttribute("position").count;
    if (!h.getAttribute("uv")) h.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    if (!h.getAttribute("color")) h.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    return h;
  });
  const g = mergeGeometries(parts);
  if (!g) throw new Error("mergeNormalized: incompatible geometries");
  for (const p of parts) p.dispose();
  for (const p of list) p.dispose();
  return g;
}

/** Overwrite UVs with world-space coordinates (metres / scale), picking the plane by face normal. */
export function worldUV(g: THREE.BufferGeometry, scale: number, vScale = scale): THREE.BufferGeometry {
  const p = g.getAttribute("position");
  const n = g.getAttribute("normal");
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i));
    const ay = Math.abs(n.getY(i));
    const az = Math.abs(n.getZ(i));
    let u: number;
    let v: number;
    if (ay >= ax && ay >= az) (u = p.getX(i)), (v = p.getZ(i));
    else if (ax >= az) (u = p.getZ(i)), (v = p.getY(i));
    else (u = p.getX(i)), (v = p.getY(i));
    uv[i * 2] = u / scale;
    uv[i * 2 + 1] = v / (ay >= ax && ay >= az ? scale : vScale);
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Upright cylinder, painted. */
export function cyl(
  r: number, h: number, x: number, y: number, z: number, color: THREE.ColorRepresentation, seg = 8, rTop = r,
): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, r, h, seg);
  g.translate(x, y, z);
  return paint(g, color);
}

/** Cylinder lying along X or Z. */
export function rod(
  axis: "x" | "z", r: number, len: number, x: number, y: number, z: number, color: THREE.ColorRepresentation, seg = 6,
): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  if (axis === "x") g.rotateZ(Math.PI / 2);
  else g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  return paint(g, color);
}

/** A painted box turned about Y around its own centre. */
export function boxY(
  w: number, h: number, d: number, x: number, y: number, z: number, rotY: number, color: THREE.ColorRepresentation, k = 1,
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.rotateY(rotY);
  g.translate(x, y, z);
  return paint(g, color, k);
}

/** A flat quad facing +Z before rotation; rotY turns it, so rotY PI faces -Z. Painted white. */
export function quad(
  w: number, h: number, x: number, y: number, z: number, rotY = 0, color: THREE.ColorRepresentation = 0xffffff,
): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  g.rotateY(rotY);
  g.translate(x, y, z);
  return paint(g, color);
}

/** Set the UV rectangle of a plane (0..1 atlas coordinates). */
export function atlasUV(g: THREE.BufferGeometry, u0: number, v0: number, u1: number, v1: number): THREE.BufferGeometry {
  const uv = g.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) < 0.5 ? u0 : u1, uv.getY(i) < 0.5 ? v0 : v1);
  return g;
}

/** An invisible box the crosshair can hit (raycasts ignore `visible`). */
export function hitBox(name: string, w: number, h: number, d: number, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false }));
  m.name = name;
  m.position.set(x, y, z);
  return m;
}
