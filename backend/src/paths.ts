import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));

/** Repo root: the nearest folder above this file with seed/rules_corpus.json. Hosted builds may move files, so fall back to cwd. */
export function findRoot(start: string, cwd = process.cwd()): string {
  for (let dir = start; ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, "seed", "rules_corpus.json"))) return dir;
    if (path.dirname(dir) === dir) return cwd;
  }
}

export const REPO_ROOT = findRoot(here);
export const SEED_DIR = path.join(REPO_ROOT, "seed");
export const DATA_DIR = path.join(REPO_ROOT, "data");

/**
 * Resolve a data file. Each candidate is a literal `new URL("...", import.meta.url)` so Vercel's bundler
 * sees the file and ships it. The hosted build also copies seed files into backend/seed-data.
 * Falls back to the same file under the repo root.
 */
export function dataFile(near: URL | URL[], fromRoot: string): string {
  for (const u of Array.isArray(near) ? near : [near]) {
    const p = fileURLToPath(u);
    if (fs.existsSync(p)) return p;
  }
  return path.join(REPO_ROOT, fromRoot);
}
