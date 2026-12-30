// What the open view says about the speech models: nothing once they are here.
import type { ModelsProblem, ModelsStatus } from "@totum/shared";

export interface ModelsNotice {
  text: string;
  /** The button that starts the download; none while it runs. */
  button?: string;
}

const PROBLEMS: Record<ModelsProblem, string> = {
  offline: "The voice download stopped: the connection was lost.",
  wrong_file: "A voice file wasn't the one Totum expects, so it was deleted.",
  no_space: "Not enough room for the voice download.",
  no_folder: "Totum couldn't make a folder for the voice download.",
  failed: "The voice download didn't work.",
};
const mb = (bytes: number) => Math.ceil(bytes / 1e6);

export function modelsNotice(status: ModelsStatus | undefined): ModelsNotice | undefined {
  if (!status) return undefined;
  const { state, doneBytes, totalBytes, dir, problem } = status;
  const elsewhere = status.fallback ? ` The usual folder on D: couldn't be made private to you, so voice files go in ${dir}.` : "";
  const left = `${mb(totalBytes - doneBytes)} MB, saved in ${dir}`;
  switch (state) {
    case "checking":
      return undefined;
    case "ready":
      return elsewhere ? { text: `Voice is ready.${elsewhere}` } : undefined;
    case "downloading":
      return { text: `Downloading voice: ${Math.floor(doneBytes / 1e6)} of ${mb(totalBytes)} MB${elsewhere && `.${elsewhere}`}` };
    case "failed":
      return { text: `${PROBLEMS[problem ?? "failed"]} Still to get: ${left}.${elsewhere}`, button: "Try again" };
    case "missing":
      return {
        text: `To talk to Totum, download its voice files once: ${left}. Models by Udgam Labs, NVIDIA (CC BY 4.0) and Silero.${elsewhere}`,
        button: "Download",
      };
  }
}
