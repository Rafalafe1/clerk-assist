import { useState } from "react";
import { applyTextSize, readTextSize, TEXT_SIZES, type TextSize } from "./textSize";

export function TextSizeControl() {
  const [size, setSize] = useState<TextSize>(readTextSize);
  const pick = (s: TextSize) => {
    setSize(s);
    applyTextSize(s);
  };
  return (
    <fieldset className="text-size">
      <legend>Text size</legend>
      {TEXT_SIZES.map((s, i) => (
        <button
          key={s.id}
          type="button"
          className={`ts-${i + 1}`}
          aria-pressed={size === s.id}
          aria-label={s.label}
          title={s.label}
          onClick={() => pick(s.id)}
        >
          A
        </button>
      ))}
    </fieldset>
  );
}
