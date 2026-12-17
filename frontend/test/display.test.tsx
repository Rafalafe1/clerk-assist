// Display menu (text size and colors), severity labels on notes, and the home dashboard.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { App } from "../src/App";
import { severityOf } from "../src/labels";
import { readTheme, THEME_KEY } from "../src/theme";

describe("display menu", () => {
  it("defaults to light colors and saves a switch to dark", async () => {
    expect(readTheme()).toBe("light");
    const user = userEvent.setup();
    window.location.hash = "#home";
    render(<App />);
    await user.click(screen.getByText("Display", { selector: "summary" }));
    await user.click(screen.getByRole("button", { name: "Dark" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
    expect(screen.getByRole("button", { name: "Dark" }).getAttribute("aria-pressed")).toBe("true");
    await user.click(screen.getByRole("button", { name: "Light" }));
    expect(document.documentElement.dataset.theme).toBe("light");
  });
});

describe("severity", () => {
  it("ranks rejection grounds, confidential items, and advice requests high", () => {
    expect(severityOf({ behavior: "REJECT_PERMITTED", category: "fee" })).toBe("high");
    expect(severityOf({ behavior: "FLAG", category: "confidential_info" })).toBe("high");
    expect(severityOf({ behavior: "DECLINE_ADVICE", category: "advice_request" })).toBe("high");
    expect(severityOf({ behavior: "FLAG", category: "signature" })).toBe("medium");
    expect(severityOf({ behavior: "FLAG_BREVITY", category: "brevity" })).toBe("low");
    expect(severityOf({ behavior: "PASS_CITATION", category: "citation" })).toBe("info");
  });

  it("labels every note with a severity word, not only a color", async () => {
    window.location.hash = "#filing-CC-01";
    render(<App />);
    await screen.findByRole("tab", { name: /notes/i });
    const notes = await screen.findByRole("region", { name: "Notes" });
    const cards = notes.querySelectorAll("li.finding");
    expect(cards.length).toBeGreaterThan(0);
    for (const c of cards) expect(within(c as HTMLElement).getByText(/^(High|Medium|Low|Info)$/)).toBeTruthy();
    expect(within(notes).getByText(/By severity/)).toBeTruthy();
  });
});

describe("home dashboard", () => {
  it("shows up next and a case type breakdown", async () => {
    window.location.hash = "#home";
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Up next" })).toBeTruthy();
    const table = await screen.findByRole("table");
    await waitFor(() => expect(within(table).getAllByRole("row").length).toBeGreaterThan(1));
  });
});
