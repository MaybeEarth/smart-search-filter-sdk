# Smart Search & Filter SDK

Performance-focused TypeScript SDK for searching, filtering, faceting, sorting, and paginating in-memory JSON lists without adding backend load.

It is built for UI-list workloads: product catalogs, restaurant menus, dashboards, admin tables, mobile lists, and offline-first screens where 5,000-10,000 rows already live on the client.

```ts
import { SmartSearchEngine } from "smart-search-filter-sdk";

const searchEngine = new SmartSearchEngine(myLargeJsonData, {
  fields: { name: 10, ingredients: 5, description: 2 },
  threshold: 0.6,
  caseSensitive: false,
  locale: ["tr", "de", "fr", "es", "pt", "it"]
});

const results = searchEngine.query("lahmcn", {
  filters: {
    category: "kebap",
    price: { min: 40, max: 200 },
    tags: { containsAny: ["indirim", "ızgara"] }
  },
  facets: ["category", "tags"],
  page: 1,
  limit: 10,
  includeMeta: true
});
```

## Why It Stands Out

- One API for fuzzy search, structured filters, facets, sorting, pagination, and score metadata.
- Match highlighting and explain mode for transparent UI results.
- Built-in autosuggest/typeahead with filters.
- Boolean `where` DSL for nested `$and`, `$or`, and `$not` filters.
- JSON-serializable index snapshots for fast boot from localStorage or IndexedDB.
- Zero runtime dependencies.
- Turkish character normalization by default: `İ/ı -> i`, `ğ -> g`, `ş -> s`, `ç -> c`, `ü -> u`, `ö -> o`.
- Built-in multilingual normalization: `tr`, `az`, `en`, `de`, `fr`, `es`, `pt`, `it`, and `default`.
- Locale escape hatch: use a single locale, a locale array, `locale: "default"`, or pass a custom normalizer.
- Local benchmark gate: 5,000 rows with typo search + filters + pagination + metadata targets p95 under 5ms.
- Current package footprint after minified build: about 6 KB gzip for `dist/index.js` on this machine.

## Benchmark

```bash
npm run benchmark
```

Latest local run on this workspace:

```text
Dataset: 5000 rows
Query: "lahmcn" with filters + pagination + metadata
P95: under 5ms on Node v24.11.1 / Windows
```

Competitor report:

```bash
npm run benchmark:competitors
```

The competitor benchmark uses the same deterministic food/catalog dataset at 1k, 5k, 10k, and 50k rows. Results are machine-dependent. Adapters label cases where a competitor does not natively provide structured filters or facets and the benchmark must post-process results. Reports include median, p95, p99, total results, and recall against SmartSearchEngine for each scenario.

## Comparison

| Library | Strongest fit | Built-in fuzzy | Field weights | Structured filters | Facets | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Smart Search & Filter SDK | UI JSON lists with search + filters + facets | Yes | Yes | Yes | Yes | Turkish normalization and pagination are first-class. |
| [Fuse.js](https://www.fusejs.io/) | Lightweight fuzzy matching | Yes | Yes | Logical/extended search | No native facet API | Very popular fuzzy library with nested search and zero dependencies. |
| [MiniSearch](https://lucaong.github.io/minisearch/index.html) | In-memory full-text search | Yes | Yes | Filter callback | No native facet API | Also supports autosuggest and mutable document indexes. |
| [FlexSearch](https://github.com/nextapps-de/flexsearch) | High-performance full-text indexing | Phonetic/partial modes | Document search | Tag-oriented search | No simple UI facet API | Strong worker/persistent-index story, broader configuration surface. |
| [Lunr.js](https://lunrjs.com/guides/searching.html) | Classic browser full-text search | Edit-distance query syntax | Boosts | Query syntax + app filtering | No native facet API | Mature BM25-style search with field scoping. |
| [Orama](https://docs.orama.com/docs/orama-js/search) | Full search-engine platform | Yes | Yes | Yes | Yes | Broader full-text/vector/hybrid search scope than this SDK. |

## When To Use

Use this SDK when the data is already in memory, the user needs instant search-as-you-type feedback, and the UI also needs structured filters, facets, and pagination.

It is a good fit for:

- E-commerce product grids.
- Food/menu search with Turkish text.
- Admin tables and dashboards.
- React, Vue, Svelte, vanilla web, and React Native list screens.
- Offline-first or local-first apps.

## When Not To Use

Use a server-side search engine when the dataset is too large to ship to the client, changes constantly, requires access control per query, or needs full-text features such as stemming dictionaries, typo analytics, semantic/vector retrieval, geosearch, distributed indexes, or highlight snippets at scale.

## API

### Initialize

```ts
const engine = new SmartSearchEngine(data, {
  fields: {
    title: 10,
    description: 2,
    tags: 5,
    "brand.name": 3
  },
  threshold: 0.6,
  caseSensitive: false,
  locale: "tr"
});
```

### Locale Options

```ts
const trEngine = new SmartSearchEngine(data, {
  fields: { name: 10 },
  locale: "tr"
});

const europeanCatalogEngine = new SmartSearchEngine(data, {
  fields: { name: 10, description: 2 },
  locale: ["tr", "az", "de", "fr", "es", "pt", "it"]
});

const customEngine = new SmartSearchEngine(data, {
  fields: { name: 10 },
  locale: (value, caseSensitive) => {
    const normalized = String(value ?? "").replace(/ß/g, "ss");
    return caseSensitive ? normalized : normalized.toLowerCase();
  }
});
```

Supported built-ins:

| Locale | Normalization behavior |
| --- | --- |
| `tr` | Turkish character folding for `İ`, `ı`, `ğ`, `ş`, `ç`, `ü`, `ö`. |
| `az` | Turkish-style folding plus Azerbaijani `Ə/ə`. |
| `de` | German umlaut folding plus `ß -> ss`. |
| `en`, `fr`, `es`, `pt`, `it` | Latin diacritics are stripped with Unicode normalization. |
| `default` | No language folding; only case handling applies when `caseSensitive` is false. |

### Match Highlighting And Explain Mode

```ts
const result = engine.query("lahmcn", {
  includeMeta: true,
  includeMatches: true,
  explain: true,
  page: 1,
  limit: 10
});

result.scores[0].matches;
// [{ field, score, queryToken, matchedText, indices }]

result.scores[0].explanation;
// { fields: { title: { weight, rawScore, weightedScore } }, filters: [...] }
```

### Autosuggest

```ts
const suggestions = engine.suggest("lahm", {
  filters: { category: "kebap" },
  limit: 5
});

// [{ suggestion: "Lahmacun", score, count, fields }]
```

### Query Items Only

```ts
const items = engine.query("lahamcun", {
  filters: {
    category: "kebap",
    price: { min: 40, max: 200 },
    tags: { containsAll: ["indirim", "acılı"] }
  },
  sort: { field: "price", direction: "asc", mode: "number" },
  page: 1,
  limit: 20
});
```

### Boolean Where DSL

```ts
const items = engine.query("", {
  where: {
    $and: [
      { category: { in: ["kebap", "fast-food"] } },
      {
        $or: [
          { price: { lt: 80 } },
          { tags: { contains: "burger" } }
        ]
      },
      { $not: { tags: { contains: "popüler" } } }
    ]
  }
});
```

### Query With Metadata

```ts
const result = engine.query("lahmcn", {
  includeMeta: true,
  facets: ["category", "tags"],
  page: 1,
  limit: 20
});

result.items;
result.total;
result.totalPages;
result.scores;
result.facets;
```

### Index Snapshots

```ts
const snapshot = engine.exportIndex();
localStorage.setItem("search-index", JSON.stringify(snapshot));

const restored = SmartSearchEngine.fromIndex(
  data,
  JSON.parse(localStorage.getItem("search-index")!),
  {
    fields: { title: 10, description: 2 },
    threshold: 0.6,
    locale: "tr"
  }
);
```

## Release Gates

```bash
npm run check
npm run docs:check
npm run size
npm run benchmark
npm run benchmark:competitors
npm pack --dry-run
```

For the full local publish gate:

```bash
npm run release:check
```

## Scripts

```bash
npm run build
npm test
npm run benchmark
npm run benchmark:competitors
npm run size
npm run docs:check
```
