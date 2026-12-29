import * as THREE from "three";
import { Scare, clamp01, hash } from "./Scare";
import { canvasTexture } from "./kit";

/** Dripping red writing on the wall, lit for a moment by something that is not the torch. */
export class RedWriting extends Scare {
  readonly id = "redWriting";
  readonly strength = 1 as const;
  readonly duration = 2.4;
  readonly peak = 1.0;
  private mat!: THREE.MeshBasicMaterial;

  protected build(): void {
    const tex = canvasTexture(1024, 256, (g) => {
      g.clearRect(0, 0, 1024, 256);
      g.fillStyle = "#b3141a";
      g.font = "bold 120px 'Courier New', monospace";
      g.textAlign = "center";
      g.fillText("HE IS ALREADY", 512, 105);
      g.fillText("HERE", 512, 215);
      // Drips under the letters.
      g.strokeStyle = "#8f0e13";
      for (let i = 0; i < 26; i++) {
        const x = 80 + (i * 37) % 860;
        const y = 120 + ((i * 53) % 120);
        g.lineWidth = 3 + (i % 4);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + (i % 3) - 1, y + 20 + ((i * 17) % 50));
        g.stroke();
      }
    });
    this.mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.6), new THREE.MeshStandardMaterial({ color: 0x3a3b36, roughness: 0.95 }));
    wall.position.set(0, 1.5, -1.5);
    const text = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.75), this.mat);
    text.position.set(0, 1.6, -1.49);
    this.root.add(wall, text);
  }

  update(t: number): void {
    // Flickers in, holds, then fades out.
    const fadeOut = 1 - clamp01((t - 1.7) / 0.6);
    const flick = t < 0.9 ? (hash(Math.floor(t * 24)) > 0.35 ? 1 : 0.1) : 1;
    this.mat.opacity = flick * fadeOut;
  }
}
