import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api";
import { Filing } from "../src/Filing";

afterEach(() => vi.restoreAllMocks());

describe("AI review", () => {
  it("lets a clerk request a quick review when the service offers it", async () => {
    vi.spyOn(api, "health").mockResolvedValue({ ok: true, ai: true });
    const recheck = vi.spyOn(api, "recheck").mockResolvedValue({ id: "CC-03" });
    render(<Filing id="CC-03" />);
    await userEvent.setup().click(await screen.findByRole("button", { name: "Review with AI" }, { timeout: 5000 }));
    await waitFor(() => expect(recheck).toHaveBeenCalledWith("CC-03", "quick"));
  });
  it("does not offer review when AI is unavailable", async () => {
    vi.spyOn(api, "health").mockResolvedValue({ ok: true, ai: false });
    render(<Filing id="CC-03" />);
    await screen.findByRole("tab", { name: /Notes/ });
    expect(screen.queryByRole("button", { name: "Review with AI" })).toBeNull();
  });
});
