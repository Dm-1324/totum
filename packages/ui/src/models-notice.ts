// What the open view says about the speech models: nothing once they are here.
import type { ModelsProblem, ModelsStatus } from "@totum/shared";

export interface ModelsNotice {
  text: string;
  /** `text` says what went wrong. */
  error?: true;
  /** While downloading, in bytes. */
  progress?: { done: number; total: number };
  button?: { label: string; action: "download" | "cancel" };
}

const PROBLEMS: Record<ModelsProblem, string> = {
  offline: "The voice download stopped: the connection was lost.",
  wrong_file: "A voice file wasn't the one Totum expects, so it was deleted.",
  no_space: "There isn't enough room for the voice files.",
  no_folder: "Totum couldn't make a folder for the voice files.",
  failed: "The voice download didn't work.",
};
const mb = (bytes: number) => Math.ceil(bytes / 1e6);

export function modelsNotice(status: ModelsStatus | undefined): ModelsNotice | undefined {
  if (!status) return undefined;
  const { state, doneBytes, totalBytes, dir, problem, file } = status;
  const elsewhere = status.fallback ? ` The usual folder on D: couldn't be made private to you, so voice files go in ${dir}.` : "";
  const left = `${mb(totalBytes - doneBytes)} MB`;
  switch (state) {
    case "checking":
      return undefined;
    case "ready":
      return elsewhere ? { text: `Voice is ready.${elsewhere}` } : undefined;
    case "downloading": {
      const which = file ? `${file.name} (file ${file.number} of ${file.of})` : "Getting ready…";
      return {
        text: `${Math.floor(doneBytes / 1e6)} of ${mb(totalBytes)} MB. ${which}${elsewhere && `.${elsewhere}`}`,
        progress: { done: doneBytes, total: totalBytes },
        button: { label: "Cancel", action: "cancel" },
      };
    }
    case "failed":
      return { text: `${PROBLEMS[problem ?? "failed"]} ${left} still to get.${elsewhere}`, error: true, button: { label: "Retry", action: "download" } };
    case "missing":
      return {
        text: `To talk to Totum, download its voice files once. They are saved in ${dir}. Models by Udgam Labs, NVIDIA (CC BY 4.0) and Silero.${elsewhere}`,
        button: { label: `Download voice files (${left})`, action: "download" },
      };
  }
}
