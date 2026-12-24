// Regression (2026-12-20): host died while indexing the Start menu, because
// Electron's Node corrupts memory decoding an odd number of UTF-16 bytes at an
// odd address. Plain Node doesn't, so only a real utility process shows it.
// Also proves host keeps answering while a 36 s model warm-up is open: the
// test never waits those 36 s, it checks the warm-up is still unanswered.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const mainDir = join(import.meta.dirname, "..");
const electronPath = createRequire(import.meta.url)("electron") as string;
/** Well under main's 5 s query timeout. */
const ON_TIME_MS = 2_000;

interface Timed<T> {
  value: T;
  ms: number;
}
interface HarnessResult {
  documents: Array<Timed<{ ok: boolean; code?: string; output?: { text: string } }>>;
  after: Timed<{ ok: boolean }>;
  echo: Timed<{ ok: boolean }>;
  audit: Timed<{ kind: string; entries: unknown[] }>;
  reply: Timed<{ ok: boolean }>;
  requests: number;
  warmUpAnswered: boolean;
}

let work: string;
let result: HarnessResult;

async function bundle(entry: string, outDir: string, fileName: string) {
  await build({
    configFile: false,
    logLevel: "error",
    define: { __TOTUM_DEV__: "true" },
    build: {
      ssr: entry,
      outDir,
      target: "esnext",
      rollupOptions: { external: ["electron", /^node:/], output: { format: "es", entryFileNames: fileName } },
    },
    ssr: { noExternal: true, external: ["electron"] },
  });
}

/**
 * A .lnk header and zeros: real shortcuts end in a zero terminator, and the
 * fault needs that last zero byte. Even sizes leave an odd count after byte 0.
 */
function shortcut(size: number): Buffer {
  const bytes = Buffer.alloc(size);
  bytes.writeUInt32LE(0x4c, 0);
  return bytes;
}

beforeAll(async () => {
  work = mkdtempSync(join(tmpdir(), "totum-host-stall-"));
  const programs = join(work, "appdata", "Microsoft", "Windows", "Start Menu", "Programs");
  mkdirSync(programs, { recursive: true });
  for (let i = 0; i < 600; i++) writeFileSync(join(programs, `App ${i}.lnk`), shortcut(1278));

  // Host's test files, bundled: main's own sources may not import them.
  await bundle(join(mainDir, "..", "host", "src", "document.fixture.ts"), join(work, "fixtures"), "fixtures.mjs");
  const { docxFile, pdfFile } = (await import(pathToFileURL(join(work, "fixtures", "fixtures.mjs")).href)) as {
    docxFile: (xml: string) => Buffer;
    pdfFile: (pages: string[]) => Buffer;
  };
  const downloads = join(work, "Downloads");
  mkdirSync(downloads);
  writeFileSync(join(downloads, "plan.pdf"), pdfFile(["Lantern night"]));
  writeFileSync(join(downloads, "plan.docx"), docxFile("<w:p><w:t>Lantern night</w:t></w:p>"));
  writeFileSync(join(downloads, "broken.pdf"), "not a pdf");
  // Node reads the bundles as modules.
  writeFileSync(join(work, "package.json"), JSON.stringify({ type: "module" }));

  await Promise.all([
    bundle(join(mainDir, "..", "host", "src", "index.ts"), join(work, "host"), "host.mjs"),
    bundle(join(mainDir, "..", "host", "src", "os", "parse-worker.ts"), join(work, "host"), "parse-worker.js"),
    bundle(join(import.meta.dirname, "host-stall.harness.ts"), join(work, "harness"), "harness.mjs"),
  ]);
  const run = spawnSync(
    electronPath,
    [
      join(work, "harness", "harness.mjs"),
      `--host=${join(work, "host", "host.mjs")}`,
      `--db=${join(work, "totum.db")}`,
      `--appdata=${join(work, "appdata")}`,
      `--downloads=${downloads}`,
      `--user-data-dir=${join(work, "profile")}`,
    ],
    { encoding: "utf8", timeout: 40_000 },
  );
  const line = run.stdout.split(/\r?\n/).find((l) => l.startsWith("HARNESS_RESULT "));
  if (!line) throw new Error(`harness failed (exit ${run.status}):\n${run.stdout}\n${run.stderr}`);
  result = JSON.parse(line.slice("HARNESS_RESULT ".length)) as HarnessResult;
}, 60_000);

afterAll(() => {
  if (work) rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

describe("host during a 36 s model warm-up, after indexing the Start menu", () => {
  it("was measured while the warm-up was still unanswered", () => {
    expect(result.requests).toBe(2);
    expect(result.warmUpAnswered).toBe(false);
  });

  it("answers a capability call on time", () => {
    expect(result.echo.value).toMatchObject({ ok: true });
    expect(result.echo.ms).toBeLessThan(ON_TIME_MS);
  });

  it("answers audit.list on time", () => {
    expect(result.audit.value.kind).toBe("audit.list");
    expect(result.audit.value.entries.length).toBeGreaterThan(0);
    expect(result.audit.ms).toBeLessThan(ON_TIME_MS);
  });

  it("answers a model request on time", () => {
    expect(result.reply.value).toMatchObject({ ok: true });
    expect(result.reply.ms).toBeLessThan(ON_TIME_MS);
  });
});

describe("the built host reading documents", () => {
  it("gets the text of a PDF and a .docx, and survives a broken one", () => {
    const [pdf, docx, broken] = result.documents;
    expect(pdf!.value).toMatchObject({ ok: true, output: { text: "Lantern night" } });
    expect(docx!.value).toMatchObject({ ok: true, output: { text: "Lantern night" } });
    expect(broken!.value).toMatchObject({ ok: false, code: "parse_failed" });
    expect(result.after.value).toMatchObject({ ok: true });
  });
});
