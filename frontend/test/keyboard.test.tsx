// Keyboard and screen reader behavior required by WCAG 2.1 AA (2.4.1, 2.4.2, 2.4.3, 2.1.1, 3.1.2, 1.4.1, 1.4.13).
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { App } from "../src/App";

async function go(hash: string) {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
}

describe("page structure", () => {
  it("has a skip link that moves focus to the main content (2.4.1)", async () => {
    const user = userEvent.setup();
    window.location.hash = "#home";
    render(<App />);
    await user.tab();
    const skip = screen.getByRole("link", { name: /skip to main content/i });
    expect(document.activeElement).toBe(skip);
    await user.keyboard("{Enter}");
    expect(document.activeElement?.closest("main")).toBeTruthy();
    expect(window.location.hash).toBe("#home");
  });

  it("gives each view its own page title (2.4.2)", async () => {
    window.location.hash = "#queue";
    render(<App />);
    await waitFor(() => expect(document.title).toBe("Queue | Clerk Assist"));
    await go("#upload");
    await waitFor(() => expect(document.title).toBe("Upload a filing | Clerk Assist"));
    await go("#filing-CC-01");
    await waitFor(() => expect(document.title).toMatch(/\| Clerk Assist$/));
    expect(document.title).not.toBe("Clerk Assist");
  });

  it("moves focus to the new heading after navigation (2.4.3)", async () => {
    window.location.hash = "#home";
    render(<App />);
    await screen.findByRole("heading", { level: 1, name: /open filings/i });
    await go("#queue");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1, name: "Queue" })));
  });

  it("has a footer link to the accessibility statement", async () => {
    window.location.hash = "#home";
    render(<App />);
    const link = screen.getByRole("link", { name: /accessibility/i });
    expect(link.closest("footer")).toBeTruthy();
    await go("#accessibility");
    expect(await screen.findByRole("heading", { level: 1, name: /accessibility/i })).toBeTruthy();
  });
});

describe("filing page", () => {
  async function openFiling() {
    window.location.hash = "#filing-CC-01";
    render(<App />);
    return screen.findByRole("tab", { name: /notes/i });
  }

  it("clearly labels the control that opens the print dialog", async () => {
    await openFiling();
    expect(screen.getByRole("button", { name: "Print or save as PDF" })).toBeTruthy();
  });

  it("tabs follow the ARIA tabs pattern: one tab stop, arrow keys, Home and End (2.1.1)", async () => {
    const user = userEvent.setup();
    const notes = await openFiling();
    const tabs = screen.getAllByRole("tab");
    expect(tabs.filter((t) => t.tabIndex === 0)).toEqual([notes]);
    notes.focus();
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: /filing text/i }));
    expect(screen.getByRole("tab", { name: /filing text/i }).getAttribute("aria-selected")).toBe("true");
    await user.keyboard("{End}");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: /history/i }));
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(notes);
    await user.keyboard("{Home}");
    expect(document.activeElement).toBe(notes);
  });

  it("Show in text moves keyboard focus to the numbered marker", async () => {
    const user = userEvent.setup();
    await openFiling();
    const show = (await screen.findAllByRole("button", { name: /show note \d+ in text/i }))[0]!;
    await user.click(show);
    await waitFor(() => expect(document.activeElement?.tagName).toBe("SUP"));
  });

  it("markers say what they are to a screen reader, not only by color (1.4.1)", async () => {
    const user = userEvent.setup();
    await openFiling();
    await user.click(screen.getByRole("tab", { name: /filing text/i }));
    const sups = document.querySelectorAll("sup.num");
    expect(sups.length).toBeGreaterThan(0);
    expect(sups[0]!.textContent).toMatch(/^Note \d+/);
  });

  it("explains highlighted text on keyboard focus", async () => {
    const user = userEvent.setup();
    await openFiling();
    await user.click(screen.getByRole("tab", { name: /filing text/i }));
    const mark = document.querySelector("mark[tabindex='0']") as HTMLElement;
    expect(mark).toBeTruthy();
    mark.focus();
    const tip = await screen.findByRole("tooltip");
    expect(tip.textContent).toMatch(/Note \d+:/);
    expect(mark.getAttribute("aria-describedby")).toBe(tip.id);
    await user.keyboard("{Enter}");
    expect(document.activeElement?.classList.contains("finding")).toBe(true);
    expect(document.activeElement?.closest("aside")?.getAttribute("aria-label")).toBe("Notes alongside filing");
  });

  it("labels each note as a rule check or an AI suggestion", async () => {
    await openFiling();
    expect((await screen.findAllByText(/^Rule check$/)).length).toBeGreaterThan(0);
  });
});

describe("tooltips (1.4.13)", () => {
  it("open on focus, link by aria-describedby, close on Escape without moving focus", async () => {
    const user = userEvent.setup();
    window.location.hash = "#queue";
    render(<App />);
    const trigger = (await screen.findAllByRole("button", { name: /about the priority score/i }))[0]!;
    trigger.focus();
    const tip = await screen.findByRole("tooltip");
    expect(trigger.getAttribute("aria-describedby")).toBe(tip.id);
    expect(tip.textContent).toMatch(/points/i);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });
});
