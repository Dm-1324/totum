import type { ModelsStatus } from "@totum/shared";
import { describe, expect, it } from "vitest";
import { modelsNotice } from "./models-notice.js";

const status = (change: Partial<ModelsStatus>): ModelsStatus => ({ state: "missing", doneBytes: 0, totalBytes: 716_000_000, dir: "D:\\Totum\\models", ...change });

describe("modelsNotice", () => {
  it("says the size and the folder before anything is downloaded", () => {
    const notice = modelsNotice(status({}));
    expect(notice?.text).toContain("They are saved in D:\\Totum\\models.");
    expect(notice?.button).toEqual({ label: "Download voice files (716 MB)", action: "download" });
    // After a cancel, only the rest.
    expect(modelsNotice(status({ doneBytes: 54_000_000 }))?.button?.label).toBe("Download voice files (662 MB)");
  });

  it("counts up, names the file and offers Cancel, then goes away", () => {
    const file = { name: "encoder.int8.onnx", number: 7, of: 10 };
    expect(modelsNotice(status({ state: "downloading", doneBytes: 120_500_000, file }))).toEqual({
      text: "120 of 716 MB. encoder.int8.onnx (file 7 of 10)",
      progress: { done: 120_500_000, total: 716_000_000 },
      button: { label: "Cancel", action: "cancel" },
    });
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

  it("says what went wrong and offers Retry", () => {
    expect(modelsNotice(status({ state: "failed", problem: "offline", doneBytes: 700_000_000 }))).toEqual({
      text: "The voice download stopped: the connection was lost. 16 MB still to get.",
      error: true,
      button: { label: "Retry", action: "download" },
    });
  });
});
