// Automated accessibility check of every view (axe-core, WCAG 2.1 AA). Synthetic snapshot data.
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../src/App";
import { violations } from "./axe";

async function at(hash: string, ready: RegExp | string) {
  window.location.hash = hash;
  render(<App />);
  await screen.findAllByText(ready, {}, { timeout: 4000 });
}

describe("axe: no WCAG A/AA violations", () => {
  it("home", async () => {
    await at("#home", /open next filing/i);
    expect(await violations()).toEqual([]);
  });
  it("queue", async () => {
    await at("#queue", /PO-01|Protection order/i);
    expect(await violations()).toEqual([]);
  });
  it("upload", async () => {
    await at("#upload", /upload a filing/i);
    expect(await violations()).toEqual([]);
  });
  it("filing notes", async () => {
    await at("#filing-CC-01", /Notes \(/);
    expect(await violations()).toEqual([]);
  });
});
