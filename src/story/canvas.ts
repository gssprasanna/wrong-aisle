import * as THREE from "three";

/** A canvas drawn in code, as a sRGB texture. */
export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const css = (c: number) => `#${c.toString(16).padStart(6, "0")}`;

/** Knitted wool: rows of small V stitches over a base colour. */
export function knitTexture(base: number): THREE.CanvasTexture {
  const t = canvasTexture(128, 128, (g) => {
    g.fillStyle = css(base);
    g.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 8) {
      for (let x = 0; x < 128; x += 8) {
        g.strokeStyle = "rgba(0,0,0,0.28)";
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + 4, y + 7);
        g.lineTo(x + 8, y);
        g.stroke();
        g.strokeStyle = "rgba(255,255,255,0.09)";
        g.beginPath();
        g.moveTo(x + 1, y + 1);
        g.lineTo(x + 4, y + 6);
        g.stroke();
      }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 3);
  return t;
}

/** Plain cotton with faint weave lines and a few stains. */
export function clothTexture(base: number, stains = false): THREE.CanvasTexture {
  const t = canvasTexture(128, 128, (g) => {
    g.fillStyle = css(base);
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = "rgba(0,0,0,0.07)";
    for (let i = 0; i < 128; i += 3) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, 128);
      g.stroke();
    }
    if (stains) {
      for (let i = 0; i < 9; i++) {
        g.fillStyle = `rgba(40,25,18,${0.08 + (i % 3) * 0.06})`;
        g.beginPath();
        g.arc((i * 47) % 128, (i * 71) % 128, 6 + (i % 4) * 4, 0, Math.PI * 2);
        g.fill();
      }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** The Lucky Mart chest logo and a name badge, on a transparent card that sits on the shirt. */
export function badgeTexture(name: string): THREE.CanvasTexture {
  return canvasTexture(256, 256, (g) => {
    g.clearRect(0, 0, 256, 256);
    g.fillStyle = "#f2c230";
    g.font = "bold 30px 'Courier New', monospace";
    g.textAlign = "center";
    g.fillText("LUCKY MART", 128, 52);
    g.fillStyle = "#f2c230";
    g.beginPath();
    g.arc(128, 100, 14, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#ece8dc";
    g.fillRect(156, 150, 88, 44);
    g.fillStyle = "#222";
    g.font = "bold 22px 'Courier New', monospace";
    g.fillText(name, 200, 180);
    g.fillStyle = "#c33";
    g.fillRect(156, 150, 88, 8);
  });
}
