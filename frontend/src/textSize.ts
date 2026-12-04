// Text size preference. Saved per browser; storage can be missing or blocked.

export const TEXT_SIZE_KEY = "clerk-assist.text-size";

export const TEXT_SIZES = [
  { id: "normal", label: "Normal text" },
  { id: "large", label: "Large text" },
  { id: "xlarge", label: "Extra large text" },
] as const;
export type TextSize = (typeof TEXT_SIZES)[number]["id"];

export function isTextSize(v: unknown): v is TextSize {
  return TEXT_SIZES.some((s) => s.id === v);
}

export function readTextSize(): TextSize {
  try {
    const v = localStorage.getItem(TEXT_SIZE_KEY);
    return isTextSize(v) ? v : "normal";
  } catch {
    return "normal";
  }
}

/** Sets the size on <html> and saves it. */
export function applyTextSize(size: TextSize): void {
  document.documentElement.dataset.textSize = size;
  try {
    localStorage.setItem(TEXT_SIZE_KEY, size);
  } catch {
    /* storage unavailable; the size lasts until the page reloads */
  }
}
