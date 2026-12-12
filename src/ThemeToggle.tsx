import { useState } from "react";

type Theme = "light" | "dark";
const KEY = "deadlock.theme";

function current(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

/** Light is the default; the dark choice is remembered in localStorage. */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const [theme, setTheme] = useState<Theme>(current);

  function toggle() {
    const next: Theme = theme === "light" ? "dark" : "light";
    if (next === "dark") document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // private mode: the choice just won't be remembered
    }
    setTheme(next);
  }

  const label = theme === "light" ? "Dark mode" : "Light mode";
  return (
    <button className={className} onClick={toggle} aria-label={`Switch to ${label.toLowerCase()}`}>
      <span className="ico" aria-hidden>
        {theme === "light" ? "☾" : "☀"}
      </span>{" "}
      <span className="txt-hide">{label}</span>
    </button>
  );
}
