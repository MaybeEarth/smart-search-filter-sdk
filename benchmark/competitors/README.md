# Competitor Benchmarking

This benchmark compares Smart Search & Filter SDK against popular client-side search libraries on UI-list workloads.

## Engines

- `SmartSearchEngine`: native fuzzy search, structured filters, facets, pagination, and metadata.
- `Fuse.js`: native fuzzy/nested/weighted search; structured filters and facets are adapter post-processing.
- `MiniSearch`: native fuzzy/boosted full-text search; structured filters and facets are adapter post-processing.
- `FlexSearch`: native document/partial search; structured filters and facets are adapter post-processing.
- `Lunr.js`: native BM25/fuzzy query syntax; structured filters and facets are adapter post-processing.

## Run

```bash
npm run benchmark:competitors
```

Use smaller local smoke runs while tuning:

```bash
node benchmark/competitors/run.mjs --sizes=1000 --runs=5 --warmup=2
```

Reports include init time, median, p95, p99, total result count, and recall against SmartSearchEngine for each scenario.

Results are machine-dependent. Treat them as reproducible evidence for this repository, not as universal claims.
