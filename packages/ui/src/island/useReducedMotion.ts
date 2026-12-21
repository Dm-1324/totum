import { useEffect, useState } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

function readPreference(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(QUERY).matches;
}

/**
 * Tracks the user's `prefers-reduced-motion: reduce` setting.
 * An explicit boolean `override` takes precedence (useful for previews and tests).
 */
export function useReducedMotion(override?: boolean): boolean {
  const [prefersReduced, setPrefersReduced] = useState<boolean>(() =>
    override !== undefined ? override : readPreference(),
  );

  useEffect(() => {
    if (override !== undefined) {
      setPrefersReduced(override);
      return;
    }
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      setPrefersReduced(false);
      return;
    }
    const media = window.matchMedia(QUERY);
    setPrefersReduced(media.matches);
    const onChange = (event: MediaQueryListEvent) => setPrefersReduced(event.matches);
    if (typeof media.addEventListener === "function") {
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    }
    return undefined;
  }, [override]);

  return override !== undefined ? override : prefersReduced;
}
