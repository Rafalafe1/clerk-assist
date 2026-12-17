// Color theme preference. Light is the default; dark is a choice the clerk makes. Saved per browser.

export const THEME_KEY = "clerk-assist.theme";

export const THEMES = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
] as const;
export type Theme = (typeof THEMES)[number]["id"];

export function isTheme(v: unknown): v is Theme {
  return THEMES.some((t) => t.id === v);
}

export function readTheme(): Theme {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return isTheme(v) ? v : "light";
  } catch {
    return "light";
  }
}

/** Sets the theme on <html> and saves it. */
export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* storage unavailable; the theme lasts until the page reloads */
  }
}
