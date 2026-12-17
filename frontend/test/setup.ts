// Tests use the demo API (a snapshot of synthetic backend responses), so no server is needed.
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

beforeEach(() => localStorage.setItem("clerk-assist.welcome.v1", "seen"));

vi.mock("../src/api", async (orig) => {
  const real = await orig<typeof import("../src/api")>();
  const { demoApi } = await import("../src/demo/demoApi");
  return { ...real, api: demoApi };
});

afterEach(() => {
  cleanup();
  window.location.hash = "";
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

// jsdom lacks these.
window.scrollTo = () => {};
Element.prototype.scrollIntoView = function () {};
window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false })) as typeof window.matchMedia;
