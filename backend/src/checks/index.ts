// Typed wrapper around checker.js. checker.js is a port of seed/checker.js and must stay unchanged.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import type { AiReply, AnalyzeResult, Citation, Expected, FilingMeta, Finding, ScoreResult } from "./types.js";
import { REPO_ROOT } from "../paths.js";

interface CheckerApi {
  analyze(text: string, meta: FilingMeta): AnalyzeResult;
  mergeAI(text: string, autos: Finding[], ai: AiReply | null, ruleIds: string[]): Finding[];
  score(expected: Expected[], findings: Finding[]): ScoreResult;
  citations(text: string): Citation[];
  FLAG_FAMILY: string[];
}

// checker.js is a browser/CommonJS UMD file. Run it with a CommonJS-style module object so it stays byte-identical.
function loadChecker(): CheckerApi {
  // Next to this module in dev and tests; under the repo root when a hosted build moves compiled files.
  const local = path.join(path.dirname(fileURLToPath(import.meta.url)), "checker.js");
  const file = fs.existsSync(local) ? local : path.join(REPO_ROOT, "backend", "src", "checks", "checker.js");
  const src = fs.readFileSync(file, "utf8");
  const mod: { exports: unknown } = { exports: {} };
  const wrapper = vm.runInThisContext(`(function (module, exports) {\n${src}\n})`, { filename: file }) as (
    m: typeof mod,
    e: unknown,
  ) => void;
  wrapper(mod, mod.exports);
  return mod.exports as CheckerApi;
}

const checker = loadChecker();

export const FLAG_FAMILY: readonly string[] = checker.FLAG_FAMILY;

export function analyze(text: string, meta: FilingMeta = {}): AnalyzeResult {
  return checker.analyze(text, meta);
}

export function mergeAI(text: string, autos: Finding[], ai: AiReply | null, ruleIds: string[]): Finding[] {
  return checker.mergeAI(text, autos, ai, ruleIds);
}

export function score(expected: Expected[], findings: Finding[]): ScoreResult {
  return checker.score(expected, findings);
}

export function citations(text: string): Citation[] {
  return checker.citations(text);
}

export * from "./types.js";
