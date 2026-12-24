import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { docxFile, pdfFile } from "../document.fixture.js";
import { documentParser } from "./parse.js";

const signal = { aborted: false, addEventListener: () => {} };
const parse = documentParser();

afterEach(() => vi.unstubAllEnvs());

describe("documentParser", () => {
  it("reads a PDF's text", async () => {
    expect(await parse(".pdf", pdfFile(["Lantern night is on Friday", "Bring a jacket"]), signal)).toEqual({
      ok: true,
      text: "Lantern night is on Friday\nBring a jacket",
      truncated: false,
    });
  }, 30_000);

  it("stops at 30 pages and says so", async () => {
    const result = await parse(".pdf", pdfFile(Array.from({ length: 40 }, (_, i) => `page ${i + 1}`)), signal);
    expect(result).toMatchObject({ ok: true, truncated: true });
    expect(result.ok && result.text.endsWith("page 30")).toBe(true);
  }, 30_000);

  it("reads a .docx: paragraphs, tabs and entities", async () => {
    const xml = '<w:document><w:p><w:r><w:t>Tom &amp; Sam</w:t><w:tab/><w:t xml:space="preserve"> ok</w:t></w:r></w:p><w:p><w:t>&#x928;</w:t></w:p></w:document>';
    expect(await parse(".docx", docxFile(xml), signal)).toEqual({ ok: true, text: "Tom & Sam\t ok\nन", truncated: false });
  });

  it("refuses a .docx that unpacks too large", async () => {
    expect(await parse(".docx", docxFile(" ".repeat(21 * 1024 * 1024)), signal)).toEqual({ ok: false, code: "parse_failed" });
  });

  it.each([".pdf", ".docx"] as const)("says a broken %s can't be read", async (type) => {
    expect(await parse(type, Buffer.from("not a document"), signal)).toEqual({ ok: false, code: "parse_failed" });
  }, 30_000);

  it("gives the parser an empty environment: no model key, nothing inherited", async () => {
    vi.stubEnv("TOTUM_MODEL_KEY", "sk-canary");
    const spy = join(mkdtempSync(join(tmpdir(), "totum-parse-")), "spy.mjs");
    writeFileSync(spy, 'import { parentPort } from "node:worker_threads"; parentPort.postMessage({ ok: true, text: JSON.stringify(process.env), truncated: false });');
    expect(await documentParser(spy)(".pdf", Buffer.alloc(1), signal)).toEqual({ ok: true, text: "{}", truncated: false });
  });

  it("kills a parser that makes host's memory balloon", async () => {
    const stuck = join(mkdtempSync(join(tmpdir(), "totum-parse-")), "stuck.mjs");
    writeFileSync(stuck, "for (;;) {}");
    let used = 0;
    const result = await documentParser(stuck, 5_000, () => (used += 600 * 1024 * 1024))(".pdf", Buffer.alloc(1), signal);
    expect(result).toEqual({ ok: false, code: "file_too_big" });
  });

  it("kills a parser that hangs, without blocking host", async () => {
    const stuck = join(mkdtempSync(join(tmpdir(), "totum-parse-")), "stuck.mjs");
    writeFileSync(stuck, "for (;;) {}");
    let ticks = 0;
    const timer = setInterval(() => ticks++, 20);
    const result = await documentParser(stuck, 500)(".pdf", Buffer.alloc(1), signal);
    clearInterval(timer);
    expect(result).toEqual({ ok: false, code: "parse_timeout" });
    expect(ticks).toBeGreaterThan(5);
  });
});
