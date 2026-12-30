import { resolve } from "node:path";
import { defineConfig } from "electron-vite";
import { nativeSpeechEngine } from "./native-speech-engine.ts";

const dir = import.meta.dirname;

// Builds main, the host utility process, the UI preload and the UI renderer.
// The agent page and its preload have their own single-file builds:
// agent.vite.config.ts and agent-preload.vite.config.ts (ADR 0004).
// Dependencies are bundled so no process loads anything from node_modules; the one
// native module is copied next to the build (native-speech-engine.ts).
//
// __TOTUM_DEV__ is true for `electron-vite dev` and false for a production
// build; host registers the test capabilities only when it is true (ADR 0005).
export default defineConfig(({ mode }) => ({
  main: {
    plugins: [nativeSpeechEngine()],
    define: { __TOTUM_DEV__: JSON.stringify(mode === "development") },
    build: {
      externalizeDeps: false,
      rollupOptions: {
        input: {
          index: resolve(dir, "src/index.ts"),
          host: resolve(dir, "../host/src/index.ts"),
          speech: resolve(dir, "../host/src/speech/index.ts"),
          // Host runs this in a worker thread to read PDFs and .docx (host/src/os/parse.ts).
          "parse-worker": resolve(dir, "../host/src/os/parse-worker.ts"),
        },
      },
    },
  },
  // Sandboxed preloads must be CommonJS and may only require "electron", so
  // everything else (the shared channel names) is bundled in.
  preload: {
    build: {
      externalizeDeps: false,
      rollupOptions: {
        input: { index: resolve(dir, "src/preload.ts") },
        output: { format: "cjs", entryFileNames: "[name].cjs" },
      },
    },
  },
  renderer: {
    root: resolve(dir, "../ui"),
    // JSX through Vite's esbuild; no React plugin, so no inline dev preamble
    // that the renderer's CSP (script-src 'self') would have to allow.
    esbuild: { jsx: "automatic" },
    build: {
      outDir: resolve(dir, "out/renderer"),
      // Fonts stay files: the CSP allows no data: URLs.
      assetsInlineLimit: 0,
      rollupOptions: {
        input: { index: resolve(dir, "../ui/index.html") },
      },
    },
  },
}));
