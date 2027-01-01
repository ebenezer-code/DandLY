import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Keeps docs/claims-evidence.md honest: every test it cites must be declared, under that exact name,
// inside the named describe block of the named file.
const REPO = resolve(__dirname, "../..");
const doc = readFileSync(resolve(REPO, "docs/claims-evidence.md"), "utf8");

// Index rows look like: | P01 | `my-app/lib/crypto/paillier.test.ts` | describe block | `test name` |
const indexRows = [...doc.matchAll(/^\| ([A-Z]\d\d) \| `([^`]+)` \| ([^|]+?) \| `([^`]+)` \|/gm)].map(
  ([, id, file, group, name]) => ({ id, file, group, name }),
);

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const quoted = (text: string) => `(["'\`])${escape(text)}\\1`;

// Where a test is declared: `it("name"`, `test("name"`, or the `)("name"` that follows `it.each([...])`.
// A name that only appears in a comment or in some other string does not count.
function declarations(source: string, name: string) {
  const pattern = new RegExp(`(?:\\b(?:it|test)|\\))\\(\\s*${quoted(name)}`, "g");
  return [...source.matchAll(pattern)].filter((match) => {
    if (!match[0].startsWith(")")) return true;
    const before = source.slice(0, match.index);
    return before.lastIndexOf("it.each(") > before.lastIndexOf("describe(");
  });
}

// The test files use flat, top-level describe blocks, so a test belongs to the nearest describe above it.
function enclosingDescribe(source: string, position: number) {
  const blocks = [...source.slice(0, position).matchAll(/\bdescribe\(\s*(["'`])(.+?)\1/g)];
  return blocks.at(-1)?.[2];
}

describe("docs/claims-evidence.md", () => {
  it("indexes exactly the number of tests it says it does", () => {
    const stated = doc.match(/The index lists (\d+) tests\./);
    expect(stated, 'the document should say "The index lists N tests."').not.toBeNull();
    expect(indexRows.length).toBe(Number(stated![1]));
    expect(new Set(indexRows.map((row) => row.id)).size).toBe(indexRows.length);
  });

  it("names tests that are declared, word for word, in the named file and describe block", () => {
    const problems = indexRows.flatMap(({ id, file, group, name }) => {
      const source = readFileSync(resolve(REPO, file), "utf8");
      const found = declarations(source, name);
      if (found.length !== 1) return [`${id}: declared ${found.length} times in ${file}`];
      const actual = enclosingDescribe(source, found[0].index!);
      return actual === group ? [] : [`${id}: in describe "${actual}", not "${group}"`];
    });
    expect(problems).toEqual([]);
  });

  it("only cites test IDs that are in its index", () => {
    const ids = new Set(indexRows.map((row) => row.id));
    const beforeIndex = doc.split("## Test index")[0];
    const cited = [...beforeIndex.matchAll(/\b([PWUKCS]\d\d)\b/g)].map(([, id]) => id);
    expect(cited.length).toBeGreaterThan(20);
    expect(cited.filter((id) => !ids.has(id))).toEqual([]);
  });
});
