// Guards the Vercel build settings. Vercel's npm rejects the workspace flag ("No workspaces found: --workspace=backend").
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "../..");
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8")) as {
  buildCommand: string;
  installCommand: string;
  functions: Record<string, { includeFiles: string }>;
};

describe("vercel.json", () => {
  it("builds by changing folders, never with the npm workspace flag", () => {
    expect(cfg.buildCommand).not.toMatch(/(^|\s)(-w|--workspace)(\s|=|$)/);
    expect(cfg.installCommand).not.toMatch(/(^|\s)(-w|--workspace)(\s|=|$)/);
    expect(cfg.buildCommand).toContain("cd backend");
    expect(cfg.buildCommand).toContain("frontend");
  });

  it("ships the function's data files", () => {
    const files = cfg.functions["api/index.js"]!.includeFiles;
    for (const f of ["seed/rules_corpus.json", "seed/filings.jsonl", "backend/src/checks/checker.js"]) {
      expect(files).toContain(f);
      expect(fs.existsSync(path.join(ROOT, f)), f).toBe(true);
    }
  });
});
