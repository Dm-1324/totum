// @vitest-environment jsdom
import type { ChatSendReply, TotumApi } from "@totum/shared";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App, APPROVED_MS, DONE_MS, MUTE_HINT_MS } from "./App.js";
import { fakeApi, fakeAskEvents } from "./fake-api.js";
import { approvalAsk, ASK_2, grantAsk } from "./fixtures.js";
import { VOICE_PROBLEMS } from "./voice-face.js";
import { watchPermissionAsks } from "./permission-asks.js";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function setup(overrides: Partial<TotumApi> = {}) {
  const events = fakeAskEvents();
  const pushes: Record<"step" | "look" | "open" | "voice" | "heard" | "models", (payload: unknown) => void> = {
    step: () => {},
    look: () => {},
    open: () => {},
    voice: () => {},
    heard: () => {},
    models: () => {},
  };
  let finish: (reply: ChatSendReply) => void = () => {};
  const api = fakeApi({
    ...events.api,
    onStep: (l) => ((pushes.step = l), () => {}),
    onLook: (l) => ((pushes.look = l), () => {}),
    onOpen: (l) => ((pushes.open = l), () => {}),
    onVoice: (l) => ((pushes.voice = l), () => {}),
    onHeard: (l) => ((pushes.heard = l), () => {}),
    onModels: (l) => ((pushes.models = l), () => {}),
    sendMessage: vi.fn(() => new Promise<ChatSendReply>((r) => (finish = r))),
    answerPermission: vi.fn<TotumApi["answerPermission"]>(async () => ({ ok: true })),
    setIslandSize: vi.fn(async () => ({ ok: true as const })),
    stopTask: vi.fn(async () => ({ ok: true as const })),
    openLog: vi.fn(async () => ({ ok: true as const })),
    askShown: vi.fn(async () => ({ ok: true as const })),
    resetConversation: vi.fn(async () => ({ ok: true as const })),
    ...overrides,
  });
  const view = render(<App api={api} asks={watchPermissionAsks(api)} />);
  return {
    api,
    events,
    view,
    push: (kind: keyof typeof pushes, payload: unknown) => act(() => pushes[kind](payload)),
    reply: (reply: ChatSendReply) => act(async () => finish(reply)),
  };
}

const state = () => screen.getByTestId("totum-pill").getAttribute("data-state");
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const input = () => screen.getByLabelText<HTMLInputElement>("Message Totum");
async function send(text: string) {
  fireEvent.change(input(), { target: { value: text } });
  await act(async () => void fireEvent.keyDown(input(), { key: "Enter" }));
}
async function pointerClick(name: string) {
  const button = screen.getByRole("button", { name });
  fireEvent.pointerDown(button, { button: 0, pointerType: "mouse" });
  await act(async () => void fireEvent.click(button, { detail: 1 }));
}
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

describe("island", () => {
  it("rests, opens on a click and closes on Escape or losing focus", () => {
    setup();
    expect(state()).toBe("rest");
    click("Open Totum");
    expect(state()).toBe("open");
    expect(document.activeElement).toBe(input());
    fireEvent.keyDown(input(), { key: "Escape" });
    expect(state()).toBe("rest");
    click("Open Totum");
    act(() => void window.dispatchEvent(new Event("blur")));
    expect(state()).toBe("rest");
  });

  it("opens with the message box focused when main asks (hotkey, tray)", () => {
    const { push } = setup();
    push("open", {});
    expect(state()).toBe("open");
    expect(document.activeElement).toBe(input());
  });

  it("goes think, act, done, rest, and keeps the reply for the open view", async () => {
    const { api, push, reply } = setup();
    click("Open Totum");
    await send("notepad khol do");
    expect(api.sendMessage).toHaveBeenCalledWith("notepad khol do");
    expect(state()).toBe("think");
    push("step", { label: "Opening an app" });
    expect(state()).toBe("act");
    expect(screen.getByText("Opening an app")).toBeTruthy();
    await reply({ ok: true, text: "Notepad khul gaya." });
    expect(state()).toBe("done");
    await wait(DONE_MS);
    expect(state()).toBe("rest");
    click("Open Totum");
    expect(screen.getByLabelText("Totum's reply").textContent).toBe("Notepad khul gaya.");
  });

  it("shows a failure as the result, and a broken bridge too", async () => {
    const { reply } = setup();
    click("Open Totum");
    await send("x");
    await reply({ ok: false, code: "agent_timeout", message: "The agent didn't answer." });
    expect(screen.getByText("Not done: The agent didn't answer.")).toBeTruthy();
  });

  it("offers Stop while a task runs and sends nothing twice", async () => {
    const { api } = setup();
    click("Open Totum");
    await send("one");
    click("Totum is thinking");
    await send("two");
    expect(api.sendMessage).toHaveBeenCalledTimes(1);
    click("Stop");
    expect(api.stopTask).toHaveBeenCalledOnce();
  });

  it("starts a new conversation and opens the log", async () => {
    const { api, reply } = setup();
    click("Open Totum");
    await send("hi");
    await reply({ ok: true, text: "hello" });
    click("Totum finished; click to open");
    click("Log");
    expect(api.openLog).toHaveBeenCalledOnce();
    await act(async () => void click("New conversation"));
    expect(api.resetConversation).toHaveBeenCalledOnce();
    expect(screen.queryByLabelText("Totum's reply")).toBeNull();
  });

  it("renders a hostile reply as text", async () => {
    const hostile = '<img src=x onerror="window.pwned=1">';
    const { reply } = setup();
    click("Open Totum");
    await send("x");
    await reply({ ok: true, text: hostile });
    click("Totum finished; click to open");
    const shown = screen.getByLabelText("Totum's reply");
    expect(shown.textContent).toBe(hostile);
    expect(shown.querySelector("img")).toBeNull();
  });

  it("tells main the size of each state and moves the eyes where main says", () => {
    const { api, push } = setup();
    expect(api.setIslandSize).toHaveBeenLastCalledWith({ width: 124, height: 34 });
    click("Open Totum");
    expect(api.setIslandSize).toHaveBeenLastCalledWith({ width: 600, height: 276 });
    push("look", { x: 2, y: 1 });
    push("look", { x: 99, y: 0 }); // malformed: ignored
    expect(screen.getByTestId("totum-eyes").querySelector<HTMLElement>(".totum-eye-track")!.style.transform).toBe(
      "translate(2px, 1px)",
    );
  });
});

describe("island questions", () => {
  it("takes the island over, one at a time, and flashes green on approve", async () => {
    const { api, events } = setup();
    act(() => {
      events.ask(approvalAsk());
      events.ask(grantAsk());
    });
    expect(state()).toBe("ask");
    expect(screen.getAllByRole("alertdialog")).toHaveLength(1);
    expect(api.askShown).toHaveBeenLastCalledWith(ASK_2);
    expect(api.setIslandSize).toHaveBeenLastCalledWith({ width: 360, height: 168 });
    await pointerClick("Approve");
    expect(api.answerPermission).toHaveBeenCalledWith(ASK_2, { decision: "approve" });
    expect(screen.getByRole("heading", { name: "Allow test.note?" })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Don't allow" }));
    await pointerClick("Allow (this session)");
    expect(state()).toBe("approved");
    await wait(APPROVED_MS);
    expect(state()).toBe("rest");
  });

  it("rejects on Enter without the green flash", async () => {
    const { api, events } = setup();
    act(() => events.ask(approvalAsk()));
    await act(async () => void fireEvent.keyDown(window, { key: "Enter" }));
    expect(api.answerPermission).toHaveBeenCalledWith(ASK_2, { decision: "deny" });
    expect(state()).toBe("rest");
  });

  it("keeps the question and says why when the answer doesn't go through", async () => {
    const { events } = setup({
      answerPermission: async () => ({ ok: false, code: "too_soon", message: "That came too quickly." }),
    });
    act(() => events.ask(approvalAsk()));
    await pointerClick("Approve");
    expect(state()).toBe("ask");
    expect(screen.getByRole("alert").textContent).toBe("That came too quickly.");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Approve" }).disabled).toBe(false);
  });

  it("stays up when the island loses focus (an app came to the front), answering nothing", async () => {
    const { api, events } = setup();
    act(() => events.ask(approvalAsk()));
    act(() => void window.dispatchEvent(new Event("blur")));
    await wait(60 * 60_000);
    expect(state()).toBe("ask");
    expect(api.answerPermission).not.toHaveBeenCalled();
    await pointerClick("Approve");
    expect(api.answerPermission).toHaveBeenCalledWith(ASK_2, { decision: "approve" });
  });

  it("closes when main says the question is over, answering nothing", () => {
    const { api, events } = setup();
    act(() => events.ask(approvalAsk()));
    act(() => events.close({ id: ASK_2 }));
    expect(state()).toBe("rest");
    expect(api.answerPermission).not.toHaveBeenCalled();
  });
});

describe("island recent list", () => {
  it("lists this session's tasks in the user's words", async () => {
    const { reply } = setup();
    click("Open Totum");
    await send("battery kitna hai");
    await reply({ ok: true, text: "80%" });
    click("Totum finished; click to open");
    expect(screen.getByRole("list", { name: "Recent tasks" }).textContent).toContain("battery kitna hai");
  });
});

describe("island open view size", () => {
  it("is as tall as its content, within the screen, with at most four recent rows", async () => {
    let content = 420;
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(() => content);
    vi.spyOn(window.screen, "availHeight", "get").mockReturnValue(700);
    const { api, reply } = setup();
    click("Open Totum");
    expect(api.setIslandSize).toHaveBeenLastCalledWith({ width: 600, height: 420 });
    expect(screen.getByTestId("totum-pill").style.height).toBe("420px");
    for (const text of ["one", "two", "three", "four", "five"]) {
      await send(text);
      await reply({ ok: true, text: "ok" });
      click("Totum finished; click to open");
    }
    expect(screen.getByRole("list", { name: "Recent tasks" }).children).toHaveLength(4);
    content = 5_000;
    click("Collapse Totum");
    click("Totum finished; click to open");
    expect(api.setIslandSize).toHaveBeenLastCalledWith({ width: 600, height: 646 });
    vi.restoreAllMocks();
  });
});

describe("island hotkey", () => {
  it("says in the open view when the shortcut couldn't be registered", async () => {
    setup({ hotkeyStatus: async () => ({ ok: true, hotkey: "Control+Shift+Space", registered: false }) });
    await act(async () => void click("Open Totum"));
    expect(screen.getByText(/Ctrl\+Shift\+Space couldn't be set up/)).toBeTruthy();
  });

  it("says nothing when it registered", async () => {
    setup();
    await act(async () => void click("Open Totum"));
    expect(screen.queryByText(/couldn't be set up/)).toBeNull();
  });
});

describe("island eyes after a task", () => {
  const mood = () => screen.getByTestId("totum-eyes").getAttribute("data-mood");

  it("shows the happy arcs only for success", async () => {
    const { reply } = setup();
    click("Open Totum");
    await send("notepad");
    await reply({ ok: true, text: "Done." });
    expect(mood()).toBe("done");
  });

  it.each<[string, ChatSendReply, string]>([
    ["a refused step", { ok: true, text: "Okay.\n\nDidn't open Camera - you said no.", failed: true }, "Didn't open Camera - you said no."],
    ["a refused step, in Hinglish", { ok: true, text: "Theek hai.\n\nCamera nahi khola - aapne mana kiya.", failed: true }, "Camera nahi khola - aapne mana kiya."],
    ["a failure in Hindi with no such line", { ok: true, text: "मॉडल ने जवाब नहीं दिया।", failed: true }, "मॉडल ने जवाब नहीं दिया।"],
    ["an error", { ok: false, code: "agent_timeout", message: "No answer." }, "Not done: No answer."],
  ])("shows neutral eyes and Not done for %s", async (_name, answer, line) => {
    const { reply } = setup();
    click("Open Totum");
    await send("x");
    await reply(answer);
    expect(mood()).toBe("rest");
    expect(document.querySelector(".totum-pill-line")!.textContent).toBe(line);
    click("Not done; click to open");
    expect(mood()).toBe("rest");
    expect(screen.queryByRole("img", { name: "Totum, smiling" })).toBeNull();
  });
});

describe("spoken replies", () => {
  const speakingSetup = () => {
    let push: (payload: unknown) => void = () => {};
    const stopSpeech = vi.fn(async () => ({ ok: true as const }));
    const setSpeakReplies = vi.fn(async (on: boolean) => ({ ok: true as const, on }));
    const s = setup({ stopSpeech, setSpeakReplies, onSpeaking: (l) => ((push = l), () => {}) });
    return { ...s, stopSpeech, setSpeakReplies, speaking: (active: boolean) => act(() => push({ active })) };
  };

  it("shows Speaking while Totum talks, and Esc silences it", () => {
    const { speaking, stopSpeech } = speakingSetup();
    speaking(true);
    expect(state()).toBe("speak");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(stopSpeech).toHaveBeenCalledTimes(1);
    speaking(false);
    expect(state()).toBe("rest");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(stopSpeech).toHaveBeenCalledTimes(1);
  });

  it("has an off-by-default toggle in the open view, and Stop while talking", async () => {
    const { speaking, stopSpeech, setSpeakReplies, api } = speakingSetup();
    click("Open Totum");
    await act(async () => {});
    const toggle = screen.getByRole<HTMLInputElement>("checkbox", { name: "Speak replies" });
    expect(toggle.checked).toBe(false);
    await act(async () => void fireEvent.click(toggle));
    expect(setSpeakReplies).toHaveBeenCalledWith(true);
    expect(toggle.checked).toBe(true);
    speaking(true);
    click("Stop");
    expect(stopSpeech).toHaveBeenCalled();
    expect(api.stopTask).not.toHaveBeenCalled();
  });
});

describe("the microphone on the island", () => {
  const status = { mic: false, muted: false, mode: "idle", reading: false, talkKey: "Right Ctrl", muteKey: "Ctrl + Alt + Shift + M" };
  const face = () => screen.queryByTestId("totum-voice-island")?.getAttribute("data-voice-state");
  const dot = () => screen.queryByTestId("totum-mic-dot");

  it("shows the key press at once, but listens only once the microphone is really open", () => {
    const { push } = setup();
    push("voice", { ...status, mode: "talk" });
    expect(face()).toBe("opening");
    expect(screen.getByText("Opening the microphone…")).toBeTruthy();
    expect(screen.getByTestId("totum-voice-island").getAttribute("data-mic-open")).toBe("false");
    expect(dot()).toBeNull();
    push("voice", { ...status, mode: "talk", mic: true });
    expect(face()).toBe("push-to-talk");
    expect(screen.getByText("Right Ctrl")).toBeTruthy();
    push("voice", { ...status, mode: "dictate", mic: true });
    expect(face()).toBe("dictation");
  });

  it("keeps a teal dot until the microphone is closed, even after the key is let go", () => {
    const { push } = setup();
    push("voice", { ...status, mic: true });
    expect(face()).toBeUndefined();
    expect(dot()).toBeTruthy();
    push("voice", status);
    expect(dot()).toBeNull();
  });

  it("a question stays on screen while the user talks, with the dot", async () => {
    const { push, events } = setup();
    act(() => events.ask(grantAsk()));
    push("voice", { ...status, mode: "talk", mic: true });
    expect(state()).toBe("ask");
    expect(dot()).toBeTruthy();
  });

  it("muted: says how to unmute, then stays as the small muted pill", async () => {
    const { push } = setup();
    push("voice", { ...status, muted: true });
    expect(face()).toBe("muted");
    expect(screen.getByText("Ctrl + Alt + Shift + M to unmute")).toBeTruthy();
    await wait(MUTE_HINT_MS);
    expect(face()).toBeUndefined();
    expect(state()).toBe("muted");
    push("voice", status);
    expect(state()).toBe("rest");
  });

  it("says why the microphone couldn't be used", () => {
    const { push } = setup();
    push("voice", { ...status, problem: "denied" });
    expect(screen.getByText("Windows is blocking the mic")).toBeTruthy();
    click("Not done; click to open");
    expect(screen.getByText(/Allow it in Settings/)).toBeTruthy();
  });

  it("reads the current state on load, and ignores malformed events", async () => {
    const { push } = setup({ getVoice: async () => ({ ok: true, status: { ...status, mode: "idle", mic: true } }) });
    await wait(0);
    expect(dot()).toBeTruthy();
    push("voice", { mic: false });
    expect(dot()).toBeTruthy();
  });
});

describe("talking to Totum", () => {
  it("every problem fits the pill's one line", () => {
    for (const line of Object.values(VOICE_PROBLEMS)) expect(line.length).toBeLessThanOrEqual(34);
  });

  const status = { mic: false, muted: false, mode: "idle", reading: false, talkKey: "Right Ctrl", muteKey: "Ctrl + Alt + Shift + M" };

  it("shows the live words, thinks while reading, then sends the text like a typed message", async () => {
    const { api, push, reply } = setup();
    push("voice", { ...status, mode: "talk", mic: true, transcript: "battery कितनी" });
    expect(screen.getByText("battery कितनी")).toBeTruthy();
    push("voice", { ...status, reading: true });
    expect(state()).toBe("think");
    push("voice", status);
    push("heard", { text: "battery कितनी है" });
    expect(api.sendMessage).toHaveBeenCalledWith("battery कितनी है");
    expect(state()).toBe("think");
    await reply({ ok: true, text: "80 percent." });
    expect(state()).toBe("done");
  });

  it("keeps the end of a long sentence in view", () => {
    const { push } = setup();
    push("voice", { ...status, mode: "talk", mic: true, transcript: "one two three four five six seven eight nine ten eleven twelve" });
    expect(screen.getByText("… five six seven eight nine ten eleven twelve")).toBeTruthy();
  });

  it("sends nothing while a task runs, and nothing malformed", async () => {
    const { api, push } = setup();
    push("heard", { text: "one" });
    push("heard", { text: "two" });
    push("heard", { text: "  " });
    push("heard", { transcript: "three" });
    expect(api.sendMessage).toHaveBeenCalledTimes(1);
  });

  it("offers the voice download with its size, and only downloads on a click", async () => {
    const cancelModels = vi.fn<TotumApi["cancelModels"]>(async () => ({ ok: false, code: "host_unavailable", message: "x" }));
    const downloadModels = vi.fn<TotumApi["downloadModels"]>(async () => ({ ok: false, code: "host_unavailable", message: "The host is down." }));
    const { push } = setup({ downloadModels, cancelModels });
    push("models", { state: "missing", doneBytes: 0, totalBytes: 716_000_000, dir: "D:\\Totum\\models" });
    push("voice", { ...status, problem: "no_models" });
    expect(screen.getByText("Click to download voice (once)")).toBeTruthy();
    click("Not done; click to open");
    expect(screen.getByText(/saved in D:/)).toBeTruthy();
    expect(downloadModels).not.toHaveBeenCalled();
    await act(async () => void click("Download voice files (716 MB)"));
    expect(downloadModels).toHaveBeenCalledOnce();
    expect(screen.getByText("The host is down.")).toBeTruthy();
    push("models", { state: "downloading", doneBytes: 5_000_000, totalBytes: 716_000_000, dir: "D:\\Totum\\models", file: { name: "encode.onnx", number: 3, of: 10 } });
    expect(screen.getByText("5 of 716 MB. encode.onnx (file 3 of 10)")).toBeTruthy();
    expect(screen.getByRole<HTMLProgressElement>("progressbar", { name: "Voice download" }).value).toBe(5_000_000);
    await act(async () => void click("Cancel"));
    expect(cancelModels).toHaveBeenCalledOnce();
    push("models", { state: "failed", problem: "offline", doneBytes: 5_000_000, totalBytes: 716_000_000, dir: "D:\\Totum\\models" });
    expect(screen.getByRole("alert").textContent).toContain("the connection was lost");
    await act(async () => void click("Retry"));
    expect(downloadModels).toHaveBeenCalledTimes(2);
    push("models", { state: "ready", doneBytes: 716_000_000, totalBytes: 716_000_000, dir: "D:\\Totum\\models" });
    expect(screen.queryByTestId("totum-voice-download")).toBeNull();
  });
});
