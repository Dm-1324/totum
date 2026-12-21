// @totum/ui: Sandboxed renderer. The island, or the Log and Grants window (#log).
import type { TotumApi } from "@totum/shared";
import "@fontsource-variable/inter";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import { LogView } from "./LogView.js";
import { watchPermissionAsks } from "./permission-asks.js";
import "./styles.css";
import "./island/island.css";

declare global {
  interface Window {
    /** Exposed by the preload (packages/main/src/preload.ts). */
    totum: TotumApi;
  }
}

const isLog = window.location.hash === "#log";
document.documentElement.classList.add(isLog ? "log" : "island");
// Before render: an ask sent before React mounts would otherwise be missed.
const asks = isLog ? undefined : watchPermissionAsks(window.totum);

const root = document.getElementById("root");
if (!root) throw new Error("missing #root");

createRoot(root).render(
  <StrictMode>{asks ? <App api={window.totum} asks={asks} /> : <LogView api={window.totum} />}</StrictMode>,
);
