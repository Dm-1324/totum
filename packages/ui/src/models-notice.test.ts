import type { ModelsStatus } from "@totum/shared";
import { describe, expect, it } from "vitest";
import { modelsNotice } from "./models-notice.js";

const status = (change: Partial<ModelsStatus>): ModelsStatus => ({ state: "missing", doneBytes: 0, totalBytes: 716_000_000, dir: "D:\\Totum\\models", ...change });

describe("modelsNotice", () => {
  it("says the size and the folder before anything is downloaded", () => {
    const notice = modelsNotice(status({}));
    expect(notice?.text).toContain("716 MB, saved in D:\\Totum\\models");
    expect(notice?.button).toBe("Download");
  });

  it("counts up without a button, then goes away", () => {
    expect(modelsNotice(status({ state: "downloading", doneBytes: 120_500_000 }))).toEqual({ text: "Downloading voice: 120 of 716 MB" });
    expect(modelsNotice(status({ state: "ready" }))).toBeUndefined();
    expect(modelsNotice(status({ state: "checking" }))).toBeUndefined();
    expect(modelsNotice(undefined)).toBeUndefined();
  });

  it("says so in every state when the files don't go to the usual folder", () => {
    const dir = "C:\\Users\\x\\AppData\\Local\\Totum\\models";
    for (const state of ["missing", "downloading", "failed", "ready"] as const) {
      expect(modelsNotice(status({ state, dir, fallback: true }))?.text).toContain(`couldn't be made private to you, so voice files go in ${dir}`);
    }
  });

  it("says what went wrong and offers another try for the rest", () => {
    const notice = modelsNotice(status({ state: "failed", problem: "offline", doneBytes: 700_000_000 }));
    expect(notice?.text).toBe("The voice download stopped: the connection was lost. Still to get: 16 MB, saved in D:\\Totum\\models.");
    expect(notice?.button).toBe("Try again");
  });
});
