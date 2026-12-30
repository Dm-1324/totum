// The speech models Totum downloads (ADR 0019): fixed addresses at a pinned
// revision, with the exact size and SHA-256 of every file. A file that doesn't
// match is never kept and never loaded.
export interface ModelFile {
  name: string;
  url: string;
  bytes: number;
  sha256: string;
}
export interface Model {
  /** Folder name; the version is a folder inside it. */
  name: string;
  version: string;
  licence: string;
  credit: string;
  files: readonly ModelFile[];
}

const SHRUTI = "https://huggingface.co/udgamlabs/Shruti-ONNX/resolve/a15d53d46583a36213432797e4f5318d9f552437/hi/sherpa-onnx/";
const PARAKEET =
  "https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8/resolve/c71fb9dd741f3f98f5149db796c59affd29341f3/";

const file = (base: string, name: string, bytes: number, sha256: string): ModelFile => ({ name, url: base + name, bytes, sha256 });

export const SPEECH_MODELS = [
  {
    name: "silero-vad",
    version: "v4",
    licence: "MIT",
    credit: "Silero VAD, Silero Team",
    files: [
      file(
        "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/",
        "silero_vad.onnx",
        643_854,
        "9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6",
      ),
    ],
  },
  {
    name: "shruti-hi",
    version: "a15d53d",
    licence: "Apache-2.0",
    credit: "Shruti, Udgam Labs",
    files: [
      file(SHRUTI, "preprocess.onnx", 912_310, "859b1bac985a6c0a9bff5b0ee520779e5ed14adbdcbe9188c664d3e918fb2203"),
      file(SHRUTI, "encode.onnx", 19_637_087, "7ea1ff910d43a70463bc1938cc8dc75438df851787de9bd0ada84c9d6e427754"),
      file(SHRUTI, "uncached_decode.onnx", 418_654, "e28312e760ac79dad7e28046ba4dabfb9b1adb6d8b01bef8059bd9c71b5242be"),
      file(SHRUTI, "cached_decode.onnx", 32_241_067, "5bf4a6cd95a15bea7506f1bc6c159a42c4ef9a8ed3fc1239e66ee19de4e1b0b3"),
      file(SHRUTI, "tokens.txt", 110_114, "7dde32df5c450b1cc7440bd614625d9ba57aaedcb9c6d4dc0e3fedbca2f116c8"),
    ],
  },
  {
    name: "parakeet-en",
    version: "c71fb9d",
    licence: "CC-BY-4.0",
    credit: "Parakeet TDT 0.6B v2, NVIDIA; converted for sherpa-onnx",
    files: [
      file(PARAKEET, "encoder.int8.onnx", 652_282_309, "928beda4b0aeebed5f577a60d7047a798228073fc3d32782ed3e7526f5760353"),
      file(PARAKEET, "decoder.int8.onnx", 7_257_753, "4d097bae3bac5c96018d5293ba39f1b657296102b142affda40378f38b020f41"),
      file(PARAKEET, "joiner.int8.onnx", 1_739_080, "77a29f3e5ac7d37074e0af465391b80f314015d5b97f0f90c6c7767f1d56f428"),
      file(PARAKEET, "tokens.txt", 9_384, "ec182b70dd42113aff6c5372c75cac58c952443eb22322f57bbd7f53977d497d"),
    ],
  },
] as const satisfies readonly Model[];
