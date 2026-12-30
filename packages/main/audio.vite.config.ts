import { resolve } from "node:path";
import { defineConfig } from "vite";

const dir = import.meta.dirname;

// The audio page (ADR 0017): out/audio/index.html, audio.js, and worklet.js,
// which runs on the audio thread. The two scripts share no code, so there is no
// third file; the page CSP and the session filter allow only this folder.
export default defineConfig({
  root: resolve(dir, "../audio"),
  base: "./",
  logLevel: "warn",
  build: {
    outDir: resolve(dir, "out/audio"),
    emptyOutDir: true,
    modulePreload: false,
    target: "esnext",
    rollupOptions: {
      input: { audio: resolve(dir, "../audio/index.html"), worklet: resolve(dir, "../audio/src/worklet.ts") },
      output: { entryFileNames: "[name].js" },
    },
  },
});
