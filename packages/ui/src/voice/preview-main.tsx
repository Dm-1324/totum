// Dev-only preview entrypoint for packages/ui/voice-preview.html.
// Not listed in electron.vite.config.ts production inputs; never accesses window.totum.
import "@fontsource-variable/inter";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { VoiceBrainPreview } from "./VoiceBrainPreview.js";
import "../island/island.css";
import "./preview.css";

const root = document.getElementById("root");
if (!root) throw new Error("missing #root");

createRoot(root).render(
  <StrictMode>
    <VoiceBrainPreview />
  </StrictMode>,
);
