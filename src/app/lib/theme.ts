import { useEffect } from "react";

export type Theme = "system" | "light" | "dark";

export function applyTheme(t: Theme) {
  try {
    localStorage.setItem("hq-theme", t);
  } catch {
    /* private mode */
  }
  const dark = t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0c0d0a" : "#fbfaf7");
}

export function useTheme(t: Theme | undefined) {
  useEffect(() => {
    const theme = t ?? ((localStorage.getItem("hq-theme") as Theme | null) ?? "system");
    applyTheme(theme);
    if (theme !== "system") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const on = () => applyTheme("system");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [t]);
}
