import { describe, expect, it } from "vitest";
import { childEnv, explorerExe, powerShellExe, windowsDir } from "./powershell.js";

describe("windowsDir", () => {
  it("uses SystemRoot, then windir", () => {
    expect(windowsDir({ SystemRoot: "C:\\Windows" })).toBe("C:\\Windows");
    expect(windowsDir({ windir: "D:\\WINDOWS" })).toBe("D:\\WINDOWS");
  });

  it("refuses a missing or non-absolute folder instead of guessing", () => {
    expect(windowsDir({})).toBeUndefined();
    expect(windowsDir({ SystemRoot: "C:Windows" })).toBeUndefined();
    expect(windowsDir({ SystemRoot: "Windows" })).toBeUndefined();
    expect(windowsDir({ SystemRoot: "\\\\server\\share" })).toBeUndefined();
  });

  it("builds absolute program paths", () => {
    expect(powerShellExe("C:\\Windows")).toBe("C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe");
    expect(explorerExe("C:\\Windows")).toBe("C:\\Windows\\explorer.exe");
  });
});

describe("childEnv", () => {
  it("drops Totum's settings and anything named like a secret, keeps the rest", () => {
    expect(
      childEnv({ PATH: "x", TOTUM_MODEL_KEY: "sk", TOTUM_MODEL: "m", TOTUM_MODEL_BASE_URL: "u", totum_model_key: "sk2", HOME: undefined }),
    ).toEqual({ PATH: "x" });
    expect(childEnv({ OPENAI_API_KEY: "a", Github_Token: "b", DB_PASSWORD: "c", CLIENT_SECRET: "d", AWS_CREDENTIALS: "e", TEMP: "t" })).toEqual({ TEMP: "t" });
  });
});
