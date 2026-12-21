import type { TotumApi } from "@totum/shared";
import { useState } from "react";
import { GrantList } from "./GrantList.js";
import { LogPanel } from "./LogPanel.js";

const VIEWS = { log: "Log", grants: "Grants" } as const;
type View = keyof typeof VIEWS;

/** The ordinary window behind the island's "Log" link. */
export function LogView({ api }: { api: TotumApi }) {
  const [view, setView] = useState<View>("log");
  return (
    <div className="app">
      <nav className="tabs" aria-label="Views">
        {(Object.keys(VIEWS) as View[]).map((v) => (
          <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>
            {VIEWS[v]}
          </button>
        ))}
      </nav>
      {view === "log" ? <LogPanel api={api} /> : <GrantList api={api} />}
    </div>
  );
}
