import { describe, expect, it } from "vitest";
import { PRODUCTION_CAPABILITY_SPECS } from "../capabilities/index.js";
import { abilityWords, askWords, capabilityLabel, REPLY_LANGUAGES } from "../capabilities/labels.js";
import { HostTaskStop, HostToMain } from "./host.js";
import { AskShownRequest, HotkeyStatusReply, HotkeyStatusRequest, IslandLook, IslandSizeRequest, IslandStep, TaskStopRequest } from "./island.js";

describe("island messages", () => {
  it("accepts what main and ui send", () => {
    expect(IslandStep.safeParse({ label: "Opening an app" }).success).toBe(true);
    expect(IslandLook.safeParse({ x: -3, y: 1.5 }).success).toBe(true);
    expect(IslandSizeRequest.safeParse({ width: 600, height: 276 }).success).toBe(true);
    expect(TaskStopRequest.safeParse({}).success).toBe(true);
    expect(AskShownRequest.safeParse({ id: "00000000-0000-4000-8000-000000000001" }).success).toBe(true);
    expect(HostTaskStop.safeParse({ type: "task.stop", taskId: "t" }).success).toBe(true);
  });

  it("rejects sizes, offsets and extra fields out of bounds", () => {
    expect(IslandSizeRequest.safeParse({ width: 5000, height: 34 }).success).toBe(false);
    expect(IslandSizeRequest.safeParse({ width: 124.5, height: 34 }).success).toBe(false);
    expect(IslandLook.safeParse({ x: 9, y: 0 }).success).toBe(false);
    expect(TaskStopRequest.safeParse({ taskId: "t" }).success).toBe(false);
    expect(AskShownRequest.safeParse({ id: "x" }).success).toBe(false);
  });

  it("labels unknown capabilities with fixed words", () => {
    expect(capabilityLabel("app.open").doing).toBe("Opening an app");
    expect(capabilityLabel("constructor").doing).toBe("Working");
    expect(capabilityLabel("app.open", "hinglish").doing).toBe("App khul raha hai");
    expect(capabilityLabel("app.open", "hindi").doing).toBe("ऐप खुल रहा है");
  });
});

describe("fixed words per capability", () => {
  it("has words in every language for every capability that ships", () => {
    for (const { id } of PRODUCTION_CAPABILITY_SPECS) {
      for (const language of REPLY_LANGUAGES) {
        const words = askWords(id, "Camera", language);
        expect(words?.title, `${id} ${language}`).toMatch(/\?$/);
        expect(words?.about.length).toBeLessThan(80);
        expect(abilityWords(id, language), `${id} ${language}`).toBeTruthy();
      }
    }
  });

  it("names the app, and has nothing to say without one or for an unknown capability", () => {
    expect(askWords("app.open", "Camera")?.title).toBe("Open Camera?");
    expect(askWords("app.open", undefined)).toBeUndefined();
    expect(askWords("constructor", "x")).toBeUndefined();
  });
});

describe("fullscreen.changed", () => {
  it("is a host message carrying one flag", () => {
    expect(HostToMain.safeParse({ type: "fullscreen.changed", active: true }).success).toBe(true);
    expect(HostToMain.safeParse({ type: "fullscreen.changed" }).success).toBe(false);
    expect(HostToMain.safeParse({ type: "fullscreen.changed", active: true, title: "x" }).success).toBe(false);
  });
});

describe("hotkey.status", () => {
  it("carries the shortcut and whether it registered, nothing else", () => {
    expect(HotkeyStatusReply.safeParse({ ok: true, hotkey: "Control+Shift+Space", registered: false }).success).toBe(true);
    expect(HotkeyStatusReply.safeParse({ ok: true, hotkey: "", registered: true }).success).toBe(false);
    expect(HotkeyStatusRequest.safeParse({ hotkey: "F1" }).success).toBe(false);
  });
});
