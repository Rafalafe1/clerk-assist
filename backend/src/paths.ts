import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));

export const REPO_ROOT = path.resolve(here, "..", "..");
export const SEED_DIR = path.join(REPO_ROOT, "seed");
export const DATA_DIR = path.join(REPO_ROOT, "data");
