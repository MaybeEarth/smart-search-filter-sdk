import { performance } from "node:perf_hooks";
import { SmartSearchEngine } from "../dist/index.js";
import { createDataset, searchConfig, standardFilters } from "./shared.mjs";

const data = createDataset(5_000);
const engine = new SmartSearchEngine(data, searchConfig);

const options = {
  filters: standardFilters,
  page: 1,
  limit: 20,
  includeMeta: true
};

for (let index = 0; index < 200; index += 1) {
  engine.query("lahmcn", options);
}

const runs = [];
for (let index = 0; index < 350; index += 1) {
  const start = performance.now();
  engine.query("lahmcn", options);
  runs.push(performance.now() - start);
}

runs.sort((left, right) => left - right);
const median = percentile(runs, 50);
const p95 = percentile(runs, 95);
const p99 = percentile(runs, 99);
const min = runs[0] ?? 0;
const max = runs[runs.length - 1] ?? 0;
const outliers = runs.filter((value) => value > p95 * 2).length;

console.log(`Dataset: ${data.length} rows`);
console.log(`Query: "lahmcn" with filters + pagination + metadata`);
console.log(`Min: ${min.toFixed(3)}ms`);
console.log(`Median: ${median.toFixed(3)}ms`);
console.log(`P95: ${p95.toFixed(3)}ms`);
console.log(`P99: ${p99.toFixed(3)}ms`);
console.log(`Max: ${max.toFixed(3)}ms`);
console.log(`Outliers (>2x P95): ${outliers}`);

if (p95 > 5) {
  console.warn("P95 exceeded the 5ms target on this machine.");
  console.warn("Tip: rerun with `node --expose-gc benchmark/benchmark.mjs` after `npm run build` to reduce GC noise.");
}

function percentile(values, percentileValue) {
  const index = Math.ceil((percentileValue / 100) * values.length) - 1;
  return values[Math.max(0, Math.min(values.length - 1, index))];
}
