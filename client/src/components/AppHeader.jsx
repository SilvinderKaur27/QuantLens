import { VIEWS } from "../lib/views.js";

/** Application header: where you are on the left, the Dark/Light toggle on the right. */
export default function AppHeader({ view, theme, onTheme }) {
  const v = VIEWS.find((x) => x.id === view);
  return (
    <header className="qv-top">
      <span className="qv-l">QuantLens {"·"} {v ? v.label : ""}</span>
      <div className="qv-seg" role="group" aria-label="Colour theme">
        <button type="button" aria-pressed={theme === "dark"} onClick={() => onTheme("dark")}>Dark</button>
        <button type="button" aria-pressed={theme === "light"} onClick={() => onTheme("light")}>Light</button>
      </div>
    </header>
  );
}
