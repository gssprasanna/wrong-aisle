// Takes screenshots of the built game for quick visual checks.
// Uses the Chrome already installed on this computer (no browser download).
//
//   npm run build && npm run shots
//   npm run shots -- out/dir
//   SHOTS_PORT=4180 npm run shots -- out/dir      (pick a free port)
//   SHOTS_JSON='[{"name":"a","q":"&x=0&z=-5&yaw=0"}]' npm run shots -- out/dir
//   SHOTS_DIST=/some/build/dir npm run shots -- out/dir   (serve that build, default dist/)
//
// Each shot opens ?debug=1 with a camera spot, waits, and saves a PNG.
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright-core";
import { preview } from "vite";

const outDir = resolve(process.argv[2] ?? "shots");
mkdirSync(outDir, { recursive: true });

const DEFAULT_SHOTS = [
  { name: "01-desk-intro", q: "&dev=1&x=0&z=13.1&yaw=0" },
  { name: "02-shop-front", q: "&dev=1&x=0&z=8&yaw=0&phase=dark" },
  { name: "03-aisle", q: "&dev=1&x=-8.5&z=8&yaw=0&phase=hunt&ghosts=none" },
  { name: "04-back-walkway", q: "&dev=1&x=0&z=-8&yaw=0&phase=hunt&ghosts=none" },
  { name: "05-loading-bay", q: "&dev=1&x=-17.6&z=-13&yaw=0&phase=escaping&ghosts=none" },
  { name: "06-scare-face", q: "&dev=1&x=0&z=0&yaw=0&scare=faceLunge&scarehold=1" },
  { name: "07-scare-hanging-body", q: "&dev=1&x=0&z=0&yaw=0&scare=hangingBody&scarehold=1" },
  { name: "08-scare-mirror", q: "&dev=1&x=0&z=0&yaw=0&scare=mirrorHands&scarehold=1" },
];
const SHOTS = process.env.SHOTS_JSON ? JSON.parse(process.env.SHOTS_JSON) : DEFAULT_SHOTS;
const PORT = Number(process.env.SHOTS_PORT ?? 4174);

const server = await preview({
  preview: { host: "127.0.0.1", port: PORT, strictPort: true },
  build: process.env.SHOTS_DIST ? { outDir: resolve(process.env.SHOTS_DIST) } : undefined,
  logLevel: "error",
});
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  timeout: 30000,
});

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  for (const s of SHOTS) {
    await page.goto(`http://127.0.0.1:${PORT}/?debug=1${s.q}`, { timeout: 20000 });
    await page.waitForTimeout(2500);
    const file = resolve(outDir, `${s.name}.png`);
    await page.screenshot({ path: file, timeout: 20000 });
    console.log("saved", file);
  }
  if (errors.length) console.log("page errors:\n" + errors.join("\n"));
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
