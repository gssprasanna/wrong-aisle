import { chromium } from "playwright-core";
import { createServer } from "vite";
// Render GLBs with dev/poc.html for a quick look. Usage:
//   ROOT=$PWD OUT=<dir> PORT=<port> SHOTS='[["name","models/people/owner.glb","&d=5&y=0.9&r=0"]]' node tools/model-shot.mjs
const server = await createServer({ root: process.env.ROOT, server: { host: "127.0.0.1", port: Number(process.env.PORT ?? 4220), strictPort: true, fs: { allow: [process.env.ROOT, process.env.KIROCREW_SCRATCH] } }, logLevel: "error" });
await server.listen();
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  for (const [name, model, extra] of JSON.parse(process.env.SHOTS)) {
    const page = await browser.newPage({ viewport: { width: 900, height: 900 } });
    page.on("pageerror", (e) => console.log("PAGEERROR", String(e)));
    await page.goto(`http://127.0.0.1:${process.env.PORT ?? 4220}/dev/poc.html?m=${encodeURIComponent(model)}${extra ?? ""}`, { timeout: 120000, waitUntil: "commit" });
    await page.waitForFunction(() => window.__done, null, { timeout: 120000 });
    console.log(name, JSON.stringify(await page.evaluate(() => window.__done)));
    await page.screenshot({ path: `${process.env.OUT}/${name}.png` });
    await page.close();
  }
} finally { await browser.close(); await server.close(); }
