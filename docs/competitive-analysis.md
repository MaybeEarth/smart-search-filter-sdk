# Competitive Analysis

This project should be positioned as a performance-first SDK for UI-list workloads, not as a general replacement for every full-text search engine.

## Market Map

- Fuse.js: strongest brand for lightweight fuzzy search. It offers weighted keys, nested search, logical/extended search, and zero dependencies.
- MiniSearch: strong in-memory full-text option with exact, prefix, fuzzy, field boosting, autosuggest, and mutable document indexes.
- FlexSearch: strongest performance/indexing story, with workers, persistent indexes, document search, tag search, highlighting, suggestions, and multiple bundles.
- Lunr.js: mature browser full-text search with BM25-style scoring, field scoping, boosting, fuzzy query syntax, and wildcards.
- Orama: broader search-engine platform with filters, facets, sorting, threshold, grouping, vector search, and hybrid search.

## Differentiation

Smart Search & Filter SDK should win on a narrower promise:

> Fast JSON-list search for frontend apps where fuzzy text search, structured filters, facets, sorting, and pagination must work together in one small dependency-free API.

The strongest product proof is not a broad feature checklist. It is a reproducible benchmark showing the SDK under common UI pressure: typo search, filters, facets, and pagination across 5,000-10,000 client-side rows.

## Messaging Rules

- Say "performance-focused for UI-list workloads", not "the fastest search engine".
- Keep claims scoped to benchmark scenarios and local runtime details.
- Mark competitor adapter limitations whenever filters/facets are implemented by post-processing.
- Keep Turkish and multilingual normalization visible because locale-aware search is a practical differentiator in local products.

## Implemented Differentiators

- Match highlighting and explain mode make fuzzy results inspectable in UI.
- Autosuggest covers the typeahead gap without requiring a separate search engine.
- Boolean `where` DSL improves structured filtering while preserving the simple `filters` API.
- JSON-serializable snapshots give a small fast-boot story for localStorage/IndexedDB.
- Benchmark reports include recall so zero-result competitor adapters are not mistaken for wins.

## V1 Boundary

V1 should still avoid becoming a broad search platform. Worker adapters, vector search, semantic ranking, mutable indexes, and hosted/search-server behavior belong outside the core unless real UI-list benchmarks prove they are needed.
