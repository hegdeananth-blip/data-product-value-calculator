/**
 * Anonymous, cookieless visit counting with GoatCounter (https://www.goatcounter.com).
 *
 * What is counted: page views (path, referrer, browser size, country from the
 * request) and a few named clicks. What is NOT: calculator inputs or results,
 * cookies, fingerprints, or anything that identifies a person. GoatCounter
 * skips localhost and honours "Do Not Track"-style opt-outs on its side.
 *
 * Everything here fails silently: if the script is blocked or the site code
 * doesn't exist yet, the calculator works exactly the same.
 */
import { SITE } from "./site";

export type TrackedEvent = "linkedin-profile-click" | "homepage-click" | "github-click" | "shared-scenario-open" | "copy-summary" | "copy-link" | "download-csv";

interface GoatCounter {
  count?: (vars: { path: string; title?: string; event?: boolean }) => void;
  path?: (p: string) => string;
  no_onload?: boolean;
}

declare global {
  interface Window {
    goatcounter?: GoatCounter;
  }
}

/** Load GoatCounter once. Page views are counted by path only, never by query string,
 *  so the scenario inputs in shared links are never sent. */
export function initAnalytics(): void {
  const code = SITE.goatcounterCode;
  if (!code || typeof window === "undefined" || typeof document === "undefined") return;
  if (!/^https?:$/.test(window.location.protocol)) return; // previews, file:// and sandboxes

  // Count "/" not "/?u=5000&...": strip the query string from every page view.
  window.goatcounter = { ...(window.goatcounter ?? {}), path: () => window.location.pathname || "/" };

  // Opening a shared scenario link is worth knowing; record it once as an event.
  const cameFromSharedLink = new URLSearchParams(window.location.search).has("u");

  const s = document.createElement("script");
  s.async = true;
  s.src = "https://gc.zgo.at/count.js";
  s.dataset.goatcounter = `https://${encodeURIComponent(code)}.goatcounter.com/count`;
  s.onload = () => {
    if (cameFromSharedLink) track("shared-scenario-open");
  };
  document.head.appendChild(s);
}

/** Count a named event. Safe to call before the script has loaded (it's then a no-op). */
export function track(event: TrackedEvent): void {
  try {
    window.goatcounter?.count?.({ path: event, title: event, event: true });
  } catch {
    /* analytics must never break the app */
  }
}
