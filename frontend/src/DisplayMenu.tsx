import { useEffect, useRef, useState } from "react";
import { applyTextSize, readTextSize, TEXT_SIZES, type TextSize } from "./textSize";
import { applyTheme, readTheme, THEMES, type Theme } from "./theme";

/** One header control for text size and light or dark colors, so the top bar stays short. */
export function DisplayMenu() {
  const [size, setSize] = useState<TextSize>(readTextSize);
  const [theme, setTheme] = useState<Theme>(readTheme);
  const ref = useRef<HTMLDetailsElement>(null);

  // Close on Escape or a click outside, and return focus to the button on Escape.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && el.open) {
        el.open = false;
        el.querySelector("summary")?.focus();
      }
    };
    const onClick = (e: MouseEvent) => {
      if (el.open && !el.contains(e.target as Node)) el.open = false;
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
    };
  }, []);

  return (
    <details className="display-menu" ref={ref}>
      <summary>Display</summary>
      <div className="display-panel">
        <fieldset className="seg">
          <legend>Text size</legend>
          {TEXT_SIZES.map((s, i) => (
            <button
              key={s.id}
              type="button"
              className={`ts-${i + 1}`}
              aria-pressed={size === s.id}
              aria-label={s.label}
              title={s.label}
              onClick={() => {
                setSize(s.id);
                applyTextSize(s.id);
              }}
            >
              A
            </button>
          ))}
        </fieldset>
        <fieldset className="seg">
          <legend>Colors</legend>
          {THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={theme === t.id}
              onClick={() => {
                setTheme(t.id);
                applyTheme(t.id);
              }}
            >
              {t.label}
            </button>
          ))}
        </fieldset>
      </div>
    </details>
  );
}
