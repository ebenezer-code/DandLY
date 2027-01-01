import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../..");
const SOURCE_DIRS = ["app", "components", "lib", "convex"];
const STORAGE_APIS = /\b(localStorage|sessionStorage|indexedDB|document\.cookie|caches\.open)\b/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "_generated" || name === "node_modules") return [];
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !name.endsWith(".test.ts") ? [path] : [];
  });
}

describe("key storage", () => {
  it("finds no browser-storage calls in the source code (static check), so unlocked keys live in memory only", () => {
    const files = SOURCE_DIRS.flatMap((dir) => sourceFiles(join(ROOT, dir)));
    expect(files.length).toBeGreaterThan(20);

    const offenders = files.filter((file) => STORAGE_APIS.test(readFileSync(file, "utf8")));
    expect(offenders).toEqual([]);
  });
});
