/**
 * When the intro plays: once per browser tab when HQ opens, unless reduced motion is on,
 * the browser is automated (tests), or the member turned it off in Settings > Profile.
 */
const SESSION_KEY = "hq-intro-played";
const OFF_KEY = "hq-intro-off";

export const introEnabled = () => {
  try {
    return localStorage.getItem(OFF_KEY) !== "1";
  } catch {
    return true;
  }
};
export const setIntroEnabled = (on: boolean) => {
  try {
    if (on) localStorage.removeItem(OFF_KEY);
    else localStorage.setItem(OFF_KEY, "1");
  } catch {
    /* private mode: nothing to remember */
  }
};

export function markIntroPlayed() {
  try {
    sessionStorage.setItem(SESSION_KEY, "1");
  } catch {
    /* ignore */
  }
}

/** Decided before the first render, so the app never flashes before the intro. */
export function shouldPlayIntro() {
  try {
    if (navigator.webdriver) return false;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    if (!introEnabled()) return false;
    return !sessionStorage.getItem(SESSION_KEY);
  } catch {
    return false;
  }
}
