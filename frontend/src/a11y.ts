// Small accessibility helpers: page titles and focus after navigation (WCAG 2.4.2, 2.4.3).
import { useEffect } from "react";

export const SITE = "Clerk Assist";

/** Sets document.title to "<title> | Clerk Assist" while the view is shown. */
export function usePageTitle(title: string | null | undefined): void {
  useEffect(() => {
    document.title = title ? `${title} | ${SITE}` : SITE;
  }, [title]);
}

/**
 * Moves focus to the view's main heading, or to <main> until the heading appears.
 * Views that load data show their heading later, so this waits for it briefly.
 */
export function focusMainHeading(main: HTMLElement | null, timeoutMs = 3000): () => void {
  if (!main) return () => {};
  const tryFocus = () => {
    const h = main.querySelector("h1");
    if (!h) return false;
    if (!h.hasAttribute("tabindex")) h.setAttribute("tabindex", "-1");
    h.focus({ preventScroll: false });
    return true;
  };
  if (tryFocus()) return () => {};
  main.focus();
  const obs = new MutationObserver(() => {
    if (tryFocus()) obs.disconnect();
  });
  obs.observe(main, { childList: true, subtree: true });
  const t = setTimeout(() => obs.disconnect(), timeoutMs);
  return () => {
    obs.disconnect();
    clearTimeout(t);
  };
}

export function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** ISO 639-3 (from the language detector) to the BCP 47 tag the lang attribute needs. */
const BCP47: Record<string, string> = {
  eng: "en", spa: "es", vie: "vi", cmn: "zh", pol: "pl", kor: "ko", arb: "ar", fra: "fr", por: "pt", rus: "ru", deu: "de", hat: "ht",
};
export const langTag = (iso3: string | null | undefined): string | undefined => (iso3 ? BCP47[iso3] : undefined);
