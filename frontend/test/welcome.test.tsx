import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { App } from "../src/App";
import { WELCOME_KEY } from "../src/Welcome";

describe("directions and disclaimer", () => {
  it("opens on first visit, remembers dismissal, and can be reopened", async () => {
    localStorage.removeItem(WELCOME_KEY);
    const user = userEvent.setup();
    const view = render(<App />);
    const dialog = await screen.findByRole("dialog", { name: "Welcome to Clerk Assist" }, { timeout: 10000 });
    expect(within(dialog).getByRole("heading", { name: "Directions" })).toBeTruthy();
    expect(within(dialog).getByRole("heading", { name: "Disclaimer" })).toBeTruthy();
    expect(within(dialog).getByText(/never real filings or personal information/i)).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: "Continue to Clerk Assist" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(localStorage.getItem(WELCOME_KEY)).toBe("seen");
    view.unmount();
    render(<App />);
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Directions and disclaimer" }));
    expect(await screen.findByRole("dialog", { name: "Welcome to Clerk Assist" }, { timeout: 10000 })).toBeTruthy();
  }, 20000);
});
