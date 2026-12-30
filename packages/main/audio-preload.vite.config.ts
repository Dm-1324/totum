import { resolve } from "node:path";
import { defineConfig } from "vite";

const dir = import.meta.dirname;

// The audio window's preload (ADR 0017): one CommonJS file that requires only
// "electron", as a sandboxed preload must. Built on its own because
// electron-vite's isolatedEntries crashes when stdout isn't a TTY.
export default defineConfig({
  logLevel: "warn",
  build: {
    outDir: resolve(dir, "out/audio-preload"),
    emptyOutDir: true,
    target: "esnext",
    minify: false,
    lib: {
      entry: resolve(dir, "src/audio-preload.ts"),
      formats: ["cjs"],
      fileName: () => "audio.cjs",
    },
    rollupOptions: { external: ["electron"] },
  },
});
