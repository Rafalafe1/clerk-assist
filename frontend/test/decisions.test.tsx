import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Filing } from "../src/Filing";

describe("clerk decisions", () => {
  it("shows a return and its history immediately after confirmation", async () => {
    const user = userEvent.setup();
    render(<Filing id="EV-02" />);
    await user.click(await screen.findByRole("button", { name: "Return for correction" }));
    await user.type(screen.getByLabelText("Your name"), "Test clerk");
    await user.type(screen.getByRole("textbox", { name: /Note/ }), "Missing information");
    await user.click(screen.getByRole("button", { name: "Confirm: Returned for correction" }));
    expect(await screen.findByText("Returned for correction", { selector: "strong" })).toBeTruthy();
    expect(screen.queryByText("Needs review", { selector: ".band" })).toBeNull();
    await user.click(screen.getByRole("tab", { name: /History/ }));
    expect(within(screen.getByRole("tabpanel")).getByText("Missing information")).toBeTruthy();
  }, 20000);

  it("shows processed after a complete filing is confirmed", async () => {
    const user = userEvent.setup();
    render(<Filing id="CC-03" />);
    await user.click(await screen.findByRole("button", { name: "Confirm complete" }));
    await user.type(screen.getByLabelText("Your name"), "Test clerk");
    await user.click(screen.getByRole("button", { name: "Confirm complete and mark processed" }));
    expect(await screen.findByText("Processed", { selector: "strong" })).toBeTruthy();
    expect(screen.queryByText("No problems found by checks", { selector: ".band" })).toBeNull();
  }, 20000);
});
