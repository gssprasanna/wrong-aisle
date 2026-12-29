// Dev-only page. Served by `npm run dev` at /dev/models.html; not part of the build.
// Shows every Blender model in a row with a 1.8 m reference box and its name.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const NAMES = [
  "figure_stand", "figure_reach", "ravi_sitting", "cash_register", "wall_phone",
  "shopping_cart", "wet_floor_sign", "mop_bucket", "cardboard_boxes",
];
const SPACING = 1.5;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a1a20);
scene.add(new THREE.HemisphereLight(0xffffff, 0x333344, 1.2));
const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.position.set(2, 5, 4);
scene.add(sun);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 6), new THREE.MeshStandardMaterial({ color: 0x555555 }));
floor.rotation.x = -Math.PI / 2;
scene.add(floor);

const mid = ((NAMES.length - 1) * SPACING) / 2;
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 50);
camera.position.set(0, 1.4, 9.5);
camera.lookAt(0, 0.9, 0);

// 1.8 m reference box, left of the row
const ref = new THREE.Mesh(
  new THREE.BoxGeometry(0.3, 1.8, 0.3),
  new THREE.MeshBasicMaterial({ color: 0x44ff88, wireframe: true }),
);
ref.position.set(-mid - 1.1, 0.9, 0);
scene.add(ref);
const labels = document.getElementById("labels")!;
function label(text: string, p: THREE.Vector3) {
  const s = document.createElement("span");
  s.textContent = text;
  labels.appendChild(s);
  const v = p.clone().project(camera);
  s.style.left = `${((v.x + 1) / 2) * innerWidth}px`;
  s.style.top = `${((1 - v.y) / 2) * innerHeight}px`;
}
renderer.render(scene, camera);
label("1.8 m ref", new THREE.Vector3(ref.position.x, -0.05, 0.4));

const loader = new GLTFLoader();
let loaded = 0;
NAMES.forEach((name, i) => {
  const x = i * SPACING - mid;
  label(name, new THREE.Vector3(x, -0.05, 0.4));
  loader.loadAsync(`${import.meta.env.BASE_URL}models/${name}.glb`).then((g) => {
    g.scene.position.x = x;
    if (name === "wall_phone") g.scene.position.y = 1.2; // wall height
    scene.add(g.scene);
  }).catch((e) => console.error(name, e)).finally(() => {
    if (++loaded === NAMES.length) {
      renderer.render(scene, camera);
      (window as unknown as { __modelsDone: boolean }).__modelsDone = true;
    }
  });
});
