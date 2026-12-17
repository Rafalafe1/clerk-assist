import { describe, expect, it, vi } from "vitest";
import { VertexProvider } from "../src/llm/vertex.js";
import { LlmError } from "../src/llm/provider.js";

describe("Vertex Gemini provider", () => {
  it("sends structured translation to the global endpoint and validates the reply", async () => {
    const send = vi.fn().mockResolvedValue({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify({ segments: [{ id: 1, en: "Hello" }] }) }] } }] });
    const provider = new VertexProvider("project-1", "global", send);
    await expect(provider.translate({ model: "gemini-3.1-flash-lite", language: "spa", segments: [{ id: 1, text: "Hola" }] })).resolves.toEqual({ segments: [{ id: 1, en: "Hello" }] });
    expect(send.mock.calls[0]![0]).toContain("aiplatform.googleapis.com/v1/projects/project-1/locations/global/publishers/google/models/gemini-3.1-flash-lite:generateContent");
    expect(send.mock.calls[0]![1]).toMatchObject({ generationConfig: { responseMimeType: "application/json", responseSchema: { type: "object" } } });
  });

  it("specifies types for string enums in the review response schema", async () => {
    const send = vi.fn().mockResolvedValue({ candidates: [{ content: { parts: [{ text: JSON.stringify({ findings: [] }) }] } }] });
    const provider = new VertexProvider("project-1", "global", send);
    await provider.judge({ model: "gemini-3.1-flash-lite", mode: "quick", system: "test", user: "synthetic" });
    expect(send.mock.calls[0]![1].generationConfig.responseSchema.properties.findings.items.properties.kind).toMatchObject({ type: "string" });
  });

  it("blocks unmasked identifiers before sending and rejects malformed replies", async () => {
    const send = vi.fn().mockResolvedValue({ candidates: [{ content: { parts: [{ text: "not json" }] } }] });
    const provider = new VertexProvider("project-1", "global", send);
    await expect(provider.judge({ model: "claude-haiku-5-5", mode: "quick", system: "test", user: "SSN 123-45-6789" })).rejects.toMatchObject({ code: "pii_not_masked" });
    expect(send).not.toHaveBeenCalled();
    await expect(provider.judge({ model: "claude-haiku-5-5", mode: "quick", system: "test", user: "synthetic" })).rejects.toBeInstanceOf(LlmError);
  });
});
