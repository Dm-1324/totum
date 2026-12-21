// Dev-only preview entrypoint for packages/ui/preview.html.
// Not listed in electron.vite.config.ts production inputs; never accesses window.totum.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { IslandPreview } from "./IslandPreview.js";
import "./island.css";
import "./preview.css";

const root = document.getElementById("root");
if (!root) throw new Error("missing #root");

createRoot(root).render(
  <StrictMode>
    <IslandPreview />
  </StrictMode>,
);
