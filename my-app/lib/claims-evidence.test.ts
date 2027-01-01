import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Keeps docs/claims-evidence.md honest: every test it cites must exist, under that exact name.
const REPO = resolve(__dirname, "../..");
const doc = readFileSync(resolve(REPO, "docs/claims-evidence.md"), "utf8");

// Index rows look like: | P01 | `my-app/lib/crypto/paillier.test.ts` | describe block | `test name` |
const indexRows = [...doc.matchAll(/^\| ([A-Z]\d\d) \| `([^`]+)` \| [^|]+ \| `([^`]+)` \|/gm)].map(([, id, file, name]) => ({ id, file, name }));

describe("docs/claims-evidence.md", () => {
  it("lists test names that exist, word for word, in the named test files", () => {
    expect(indexRows.length).toBeGreaterThanOrEqual(50);
    const missing = indexRows.filter(({ file, name }) => {
      const source = readFileSync(resolve(REPO, file), "utf8");
      return !['"', "'", "`"].some((quote) => source.includes(`${quote}${name}${quote}`));
    });
    expect(missing).toEqual([]);
  });

  it("only cites test IDs that are in its index", () => {
    const ids = new Set(indexRows.map((row) => row.id));
    const beforeIndex = doc.split("## Test index")[0];
    const cited = [...beforeIndex.matchAll(/\b([PWUKCS]\d\d)\b/g)].map(([, id]) => id);
    expect(cited.length).toBeGreaterThan(20);
    expect(cited.filter((id) => !ids.has(id))).toEqual([]);
  });
});
