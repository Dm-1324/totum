import { Eyes } from "../island/Eyes.js";
import "../island/island.css";
import "./settings.css";

export const SETTINGS_NAV_ITEMS = [
  { id: "general", label: "General" },
  { id: "voice", label: "Voice" },
  { id: "memory", label: "Memory" },
  { id: "model", label: "Model and privacy" },
  { id: "permissions", label: "Permissions and log" },
] as const;

export type SettingsNavId = (typeof SETTINGS_NAV_ITEMS)[number]["id"];

export interface SettingsNavProps {
  active: SettingsNavId;
  onNavigate?: ((id: SettingsNavId) => void) | undefined;
  reducedMotion?: boolean | undefined;
}

/** Shared Settings sidebar navigation used by VoiceSettings and MemoryPage. */
export function SettingsNav({ active, onNavigate, reducedMotion }: SettingsNavProps) {
  return (
    <nav aria-label="Settings" className="totum-settings-nav">
      <div className="totum-settings-brand">
        <div className="totum-settings-eyes-pill">
          <Eyes mood="rest" scale={0.55} bg="transparent" reducedMotion={reducedMotion} />
        </div>
        <div className="totum-settings-brand-title">Settings</div>
      </div>

      {SETTINGS_NAV_ITEMS.map((item) => (
        <button
          key={item.id}
          type="button"
          className="totum-settings-nav-item"
          aria-current={active === item.id ? "page" : undefined}
          onClick={() => onNavigate?.(item.id)}
        >
          {item.label}
        </button>
      ))}
    </nav>
  );
}
