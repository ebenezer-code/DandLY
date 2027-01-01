import { describe, expect, it } from "vitest";
import { extractNumericColumns, fromFixedPoint, MAX_ENCRYPTED_CELLS, parseCsv, toFixedPoint } from "./csv";

describe("parseCsv", () => {
  it("handles quoted fields, escaped quotes, commas and CRLF", () => {
    const rows = parseCsv('Name,Note\r\n"Smith, J","said ""hi"""\nLee,ok\n');
    expect(rows).toEqual([
      ["Name", "Note"],
      ["Smith, J", 'said "hi"'],
      ["Lee", "ok"],
    ]);
  });

  it("skips blank lines", () => {
    expect(parseCsv("a,b\n\n1,2\n\n")).toEqual([["a", "b"], ["1", "2"]]);
  });
});

describe("fixed-point conversion", () => {
  it.each([
    ["12.5", 2, 1250n],
    ["-0.05", 2, -5n],
    ["7", 0, 7n],
    ["3.14159", 2, 314n],
  ] as const)("converts %s with %i decimals", (value, decimals, expected) => {
    expect(toFixedPoint(value, decimals)).toBe(expected);
  });

  it.each([
    [1250n, 2, "12.50"],
    [-5n, 2, "-0.05"],
    [7n, 0, "7"],
    [24357n, 2, "243.57"],
  ] as const)("formats %s with %i decimals", (value, decimals, expected) => {
    expect(fromFixedPoint(value, decimals)).toBe(expected);
  });
});

describe("extractNumericColumns", () => {
  it("finds numeric columns and skips text and empty cells", () => {
    const { columns, rowsUsed, totalRows } = extractNumericColumns(
      'Item,Price,Qty,Note\nPens,2.50,10,ok\nBooks,"1,000",,x\nBags,-0.25,2,y\n',
    );
    expect(rowsUsed).toBe(3);
    expect(totalRows).toBe(3);
    expect(columns.map((c) => c.name)).toEqual(["Price", "Qty"]);

    const [price, qty] = columns;
    expect(price.decimals).toBe(2);
    expect(price.values).toEqual([250n, 100000n, -25n]);
    expect(qty.values).toEqual([10n, 2n]);
  });

  it("matches the totals of the sample CSV in docs/sample-data", () => {
    const csv = [
      "Item,Price,Quantity,Revenue",
      "Pens,2.50,10,25.00",
      "Notebooks,4.75,8,38.00",
      "Books,12.99,3,38.97",
      "Bags,25.00,2,50.00",
      "Calculators,18.40,4,73.60",
      "Folders,1.20,15,18.00",
    ].join("\n");
    const sums = Object.fromEntries(
      extractNumericColumns(csv).columns.map((c) => [c.name, fromFixedPoint(c.values.reduce((a, b) => a + b, 0n), c.decimals)]),
    );
    expect(sums).toEqual({ Price: "64.84", Quantity: "42", Revenue: "243.57" });
  });

  it("stops at 500 cells, using whole rows", () => {
    expect(MAX_ENCRYPTED_CELLS).toBe(500);
    const rows = Array.from({ length: 400 }, (_, i) => `${i},${i * 2}`);
    const { columns, rowsUsed, totalRows } = extractNumericColumns(["A,B", ...rows].join("\n"));
    expect(totalRows).toBe(400);
    expect(rowsUsed).toBe(MAX_ENCRYPTED_CELLS / 2);
    expect(columns.every((c) => c.values.length === rowsUsed)).toBe(true);
  });

  it("returns nothing for a CSV without numeric columns", () => {
    expect(extractNumericColumns("a,b\nx,y\n").columns).toEqual([]);
  });
});
