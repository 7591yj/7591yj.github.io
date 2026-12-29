const THEME_KEY = "theme";
let isWatchingSystemPreference = false;
let unsavedTheme: ThemePreference | undefined;

export type Theme = "light" | "dark";
type ThemePreference = Theme | "system";

function shouldFollowSystemPreference(): boolean {
  const stored = getStoredTheme();
  return !stored || stored === "system";
}

function systemThemeFromEvent(event: MediaQueryListEvent): Theme {
  return event.matches ? "dark" : "light";
}

function getSystemPreference(): Theme {
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function getStoredTheme(): ThemePreference | null {
  if (typeof window === "undefined") return null;
  if (unsavedTheme) return unsavedTheme;
  try {
    const stored = localStorage.getItem(THEME_KEY);
    return stored === "light" || stored === "dark" ? stored : null;
  } catch {
    return null;
  }
}

function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  if (root.getAttribute("data-theme") === theme) return;

  const update = () => root.setAttribute("data-theme", theme);
  if (
    !document.startViewTransition ||
    !CSS.supports("selector(:active-view-transition-type(theme))") ||
    root.matches(":active-view-transition") ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    update();
    return;
  }
  const transition = document.startViewTransition({
    types: ["theme"],
    update() {
      transition.types.add("theme-reveal");
      update();
    },
  });
  void transition.ready.catch(() => undefined);
}

export function initTheme(): void {
  const stored = getStoredTheme();
  const theme = stored === "system" || !stored ? getSystemPreference() : stored;
  applyTheme(theme);
}

function setTheme(preference: ThemePreference): void {
  try {
    if (preference === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, preference);
    unsavedTheme = undefined;
  } catch {
    unsavedTheme = preference;
  }
  applyTheme(preference === "system" ? getSystemPreference() : preference);
}

export function getCurrentTheme(): Theme {
  const stored = getStoredTheme();
  if (stored === "system" || !stored) {
    return getSystemPreference();
  }
  return stored;
}

export function toggleTheme(): void {
  const current = getCurrentTheme();
  setTheme(current === "dark" ? "light" : "dark");
}

export function watchSystemPreference(callback?: (theme: Theme) => void): void {
  if (isWatchingSystemPreference) return;
  isWatchingSystemPreference = true;

  window
    .matchMedia("(prefers-color-scheme: dark)")
    .addEventListener("change", (e: MediaQueryListEvent) => {
      if (shouldFollowSystemPreference()) {
        const theme = systemThemeFromEvent(e);
        applyTheme(theme);
        callback?.(theme);
      }
    });
}
