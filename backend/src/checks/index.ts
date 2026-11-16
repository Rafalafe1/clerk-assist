// Typed wrapper around checker.js. checker.js is a port of seed/checker.js and must stay unchanged.
import fs from "node:fs";
import vm from "node:vm";
import type { AiReply, AnalyzeResult, Citation, Expected, FilingMeta, Finding, ScoreResult } from "./types.js";
import { dataFile } from "../paths.js";

interface CheckerApi {
  analyze(text: string, meta: FilingMeta): AnalyzeResult;
  mergeAI(text: string, autos: Finding[], ai: AiReply | null, ruleIds: string[]): Finding[];
  score(expected: Expected[], findings: Finding[]): ScoreResult;
  citations(text: string): Citation[];
  FLAG_FAMILY: string[];
}

// checker.js is a browser/CommonJS UMD file. Run it with a CommonJS-style module object so it stays byte-identical.
function loadChecker(): CheckerApi {
  const file = dataFile(new URL("./checker.js", import.meta.url), "backend/src/checks/checker.js");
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
