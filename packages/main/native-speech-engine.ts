import { cpSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import type { Plugin } from "vite";

/**
 * Copies the speech engine (sherpa-onnx, a native module that can't be bundled)
 * to out/native, which is where the speech process loads it from (ADR 0018).
 */
export function nativeSpeechEngine(): Plugin {
  let outDir = "";
  return {
    name: "totum-native-speech-engine",
    configResolved: (config) => void (outDir = resolve(config.root, config.build.outDir)),
    closeBundle() {
      const wrapper = createRequire(resolve(import.meta.dirname, "../host/package.json")).resolve("sherpa-onnx-node/package.json");
      const binary = createRequire(wrapper).resolve("sherpa-onnx-win-x64/package.json");
      for (const [name, manifest] of [["sherpa-onnx-node", wrapper], ["sherpa-onnx-win-x64", binary]] as const) {
        const target = join(outDir, "..", "native", "node_modules", name);
        const done = join(target, "package.json");
        // A running Totum holds the files open, so they are only copied when the version changed.
        if (existsSync(done) && readFileSync(done, "utf8") === readFileSync(manifest, "utf8")) continue;
        mkdirSync(target, { recursive: true });
        cpSync(dirname(manifest), target, { recursive: true, dereference: true });
      }
    },
  };
}
