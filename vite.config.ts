import { defineConfig } from "vite";

export default defineConfig({
  // itch.io serves the game from a sub-path, so all asset paths must be relative.
  base: "./",
  server: {
    host: "127.0.0.1",
    port: 5173,
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
  },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 1200,
  },
});
