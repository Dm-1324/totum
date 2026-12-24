// Speaks text with Windows' built-in voice (System.Speech in PowerShell, ADR
// 0015). One process per utterance: killing it stops the sound at once. The
// text goes in on stdin as base64, never on the command line or in the script.
import { spawn } from "node:child_process";
import { childEnv, powerShellExe, system32, windowsDir } from "./powershell.js";

export interface Utterance {
  stop(): void;
}
/** Starts speaking; `ended` is called once, however it ends (also after stop). */
export type Voice = (text: string, hindi: boolean, ended: () => void) => Utterance;

/**
 * Reads one line "<host pid> <hi|en> <base64 text>". Hindi takes an installed
 * hi-IN voice, else the default one. It stops itself if host is gone.
 */
export const SPEECH_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$parts = [Console]::In.ReadLine().Split(' ')
$text = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($parts[2]))
$voice = New-Object System.Speech.Synthesis.SpeechSynthesizer
if ($parts[1] -eq 'hi') {
  $hindi = $voice.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -eq 'hi-IN' } | Select-Object -First 1
  if ($hindi) { $voice.SelectVoice($hindi.VoiceInfo.Name) }
}
$prompt = $voice.SpeakAsync($text)
while (-not $prompt.IsCompleted) {
  if (-not (Get-Process -Id $parts[0] -ErrorAction SilentlyContinue)) { break }
  Start-Sleep -Milliseconds 200
}
$voice.Dispose()
`;

export const speechInput = (text: string, hindi: boolean, pid: number) =>
  `${pid} ${hindi ? "hi" : "en"} ${Buffer.from(text, "utf8").toString("base64")}\n`;

export function windowsVoice(start: typeof spawn = spawn): Voice {
  return (text, hindi, ended) => {
    let over = false;
    const end = () => {
      if (over) return;
      over = true;
      ended();
    };
    const dir = windowsDir();
    if (!dir) {
      queueMicrotask(end);
      return { stop: end };
    }
    const child = start(powerShellExe(dir), ["-NoProfile", "-NonInteractive", "-Command", SPEECH_SCRIPT], {
      cwd: system32(dir),
      env: childEnv(),
      windowsHide: true,
      stdio: ["pipe", "ignore", "ignore"],
    });
    child.on("exit", end);
    child.on("error", end);
    child.stdin?.on("error", () => {});
    child.stdin?.end(speechInput(text, hindi, process.pid));
    return {
      stop: () => {
        child.kill();
        end();
      },
    };
  };
}
