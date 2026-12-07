// Colour theme choice, kept in localStorage. Display only.
export const THEME_KEY = "quantlens-theme";
export const THEMES = ["dark", "light"];

export function readTheme() {
  try {
    const v = typeof localStorage !== "undefined" ? localStorage.getItem(THEME_KEY) : null;
    return THEMES.includes(v) ? v : "dark";
  } catch {
    return "dark"; // storage blocked: fall back to the design default
  }
}

export function saveTheme(theme) {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* storage blocked: the choice simply is not remembered */
  }
}
