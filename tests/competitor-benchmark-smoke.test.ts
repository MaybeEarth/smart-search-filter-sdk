import { describe, expect, it } from "vitest";
import { runCompetitorBenchmark } from "../benchmark/competitors/run.mjs";

describe("competitor benchmark", () => {
  it("runs every adapter on a small deterministic dataset", () => {
    const report = runCompetitorBenchmark({
      sizes: [100],
      runs: 1,
      warmup: 0
    });

    expect(report.packages.map((pkg) => pkg.engine)).toEqual([
      "SmartSearchEngine",
      "Fuse.js",
      "MiniSearch",
      "FlexSearch",
      "Lunr.js"
    ]);
    expect(report.rows).toHaveLength(25);
    expect(report.rows.every((row) => Number.isFinite(row.p95))).toBe(true);
    expect(report.rows.every((row) => Number.isFinite(row.p99))).toBe(true);
    expect(report.rows.every((row) => Number.isFinite(row.recall))).toBe(true);
  });
});
