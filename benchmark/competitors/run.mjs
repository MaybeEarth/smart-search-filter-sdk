import { performance } from "node:perf_hooks";
import { pathToFileURL } from "node:url";
import { adapters, packageGzipSize, packageVersion } from "./adapters.mjs";
import { benchmarkScenarios, createDataset, formatMs, measureQuery } from "../shared.mjs";

const config = parseArgs(process.argv.slice(2));

export function runCompetitorBenchmark(options = {}) {
  const sizes = options.sizes ?? config.sizes;
  const rows = [];
  const packages = adapters.map((adapter) => ({
    engine: adapter.name,
    version: packageVersion(adapter.packageName),
    gzipKB: packageGzipSize(adapter.packageName) / 1024,
    apiLines: adapter.apiLines,
    capability: adapter.capability
  }));

  for (const size of sizes) {
    const data = createDataset(size);

    for (const adapter of adapters) {
      const heapBefore = process.memoryUsage().heapUsed;
      const initStart = performance.now();
      const instance = adapter.create(data);
      const initMs = performance.now() - initStart;
      const heapAfter = process.memoryUsage().heapUsed;
      const runs = options.runs ?? config.runsForSize(size);
      const warmup = options.warmup ?? config.warmupForSize(size);

      for (const scenario of benchmarkScenarios) {
        const measurement = measureQuery(() => instance.query(scenario), { runs, warmup });
        rows.push({
          size,
          engine: adapter.name,
          scenario: scenario.id,
          initMs,
          median: measurement.median,
          p95: measurement.p95,
          p99: measurement.p99,
          total: measurement.lastResult?.total ?? measurement.lastResult?.items?.length ?? 0,
          heapDeltaMB: (heapAfter - heapBefore) / 1024 / 1024,
          runs,
          warmup
        });
      }
    }
  }

  const baselineTotals = new Map(
    rows
      .filter((row) => row.engine === "SmartSearchEngine")
      .map((row) => [`${row.size}:${row.scenario}`, row.total])
  );

  for (const row of rows) {
    const baseline = baselineTotals.get(`${row.size}:${row.scenario}`) ?? row.total;
    row.recall = baseline === 0 ? 1 : row.total / baseline;
  }

  return {
    generatedAt: new Date().toISOString(),
    node: process.version,
    platform: `${process.platform}/${process.arch}`,
    packages,
    rows
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = runCompetitorBenchmark();
  printReport(report);
}

export function printReport(report) {
  console.log(`# Competitor Benchmark Report`);
  console.log("");
  console.log(`Generated: ${report.generatedAt}`);
  console.log(`Runtime: ${report.node} on ${report.platform}`);
  console.log("");
  console.log("Benchmarks are machine-dependent. Competitor filters/facets are marked when implemented as post-processing adapters.");
  console.log("");
  console.log("## Package Footprint");
  console.log("");
  console.log("| Engine | Version | Gzip KB | API lines | Capability notes |");
  console.log("| --- | ---: | ---: | ---: | --- |");
  for (const pkg of report.packages) {
    console.log(`| ${pkg.engine} | ${pkg.version} | ${pkg.gzipKB.toFixed(1)} | ${pkg.apiLines} | ${pkg.capability} |`);
  }

  console.log("");
  console.log("## Query Timings");
  console.log("");
  console.log("| Rows | Engine | Scenario | Init ms | Median ms | P95 ms | P99 ms | Total | Recall | Heap MB | Runs |");
  console.log("| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |");
  for (const row of report.rows) {
    console.log(
      `| ${row.size} | ${row.engine} | ${row.scenario} | ${formatMs(row.initMs)} | ${formatMs(row.median)} | ${formatMs(row.p95)} | ${formatMs(row.p99)} | ${row.total} | ${(row.recall * 100).toFixed(1)}% | ${row.heapDeltaMB.toFixed(2)} | ${row.runs} |`
    );
  }
}

function parseArgs(args) {
  const sizesArg = readArg(args, "--sizes");
  const runsArg = readArg(args, "--runs");
  const warmupArg = readArg(args, "--warmup");
  const sizes = sizesArg ? sizesArg.split(",").map((value) => Number(value.trim())).filter(Boolean) : [1_000, 5_000, 10_000, 50_000];

  return {
    sizes,
    runsForSize(size) {
      if (runsArg) {
        return Number(runsArg);
      }

      return size >= 50_000 ? 2 : 12;
    },
    warmupForSize(size) {
      if (warmupArg) {
        return Number(warmupArg);
      }

      return size >= 50_000 ? 1 : 3;
    }
  };
}

function readArg(args, name) {
  const exact = args.find((arg) => arg.startsWith(`${name}=`));
  if (exact) {
    return exact.slice(name.length + 1);
  }

  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}
