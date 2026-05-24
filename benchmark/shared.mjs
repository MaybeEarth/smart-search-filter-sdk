import { performance } from "node:perf_hooks";

export const fieldWeights = {
  title: 10,
  name: 8,
  description: 2,
  tags: 5,
  "brand.name": 3
};

export const searchConfig = {
  fields: fieldWeights,
  threshold: 0.6,
  caseSensitive: false,
  locale: "tr"
};

export const standardFilters = {
  category: "kebap",
  price: { min: 40, max: 200 },
  tags: { containsAny: ["indirim", "ızgara"] }
};

const categories = ["kebap", "fast-food", "ev-yemegi", "tatli"];
const names = [
  "Antep Lahmacun",
  "Urfa Kebap",
  "Çıtır Tavuk Burger",
  "Mercimek Çorbası",
  "Adana Kebap",
  "İskender",
  "Tavuk Şiş",
  "Fındık Lahmacun"
];
const tagSets = [
  ["indirim", "acılı", "fırın"],
  ["ızgara", "popüler"],
  ["burger", "indirim"],
  ["vejetaryen", "günlük"],
  ["acılı", "ızgara"],
  ["klasik", "yoğurtlu"]
];

export const benchmarkScenarios = [
  {
    id: "typo-fuzzy",
    label: "Typo fuzzy search",
    term: "lahmcn",
    options: { page: 1, limit: 20, includeMeta: true }
  },
  {
    id: "search-filters",
    label: "Search + filters",
    term: "lahmcn",
    options: { filters: standardFilters, includeMeta: true }
  },
  {
    id: "search-filters-page",
    label: "Search + filters + pagination",
    term: "lahmcn",
    options: { filters: standardFilters, page: 1, limit: 20, includeMeta: true }
  },
  {
    id: "facet-count",
    label: "Facet count",
    term: "lahmcn",
    options: { filters: standardFilters, facets: ["category", "tags"], page: 1, limit: 20, includeMeta: true }
  },
  {
    id: "empty-filtering",
    label: "Empty query filtering",
    term: "",
    options: { filters: standardFilters, page: 1, limit: 20, includeMeta: true }
  }
];

export function createDataset(size) {
  return Array.from({ length: size }, (_, index) => {
    const name = names[index % names.length];

    return {
      id: index + 1,
      name,
      title: `${name} Menü ${index + 1}`,
      description: `${name} için hızlı teslimat ve taze malzeme. Lahmacun sevenlere özel seçenekler.`,
      category: categories[index % categories.length],
      price: 35 + (index % 220),
      tags: tagSets[index % tagSets.length],
      brand: {
        name: index % 2 === 0 ? "Usta Sofrası" : "Şehir Lezzetleri"
      },
      meta: {
        rating: 3.5 + (index % 15) / 10
      }
    };
  });
}

export function measureQuery(query, options = {}) {
  const warmup = options.warmup ?? 100;
  const runs = options.runs ?? 250;
  let lastResult;

  for (let index = 0; index < warmup; index += 1) {
    lastResult = query();
  }

  const timings = [];
  for (let index = 0; index < runs; index += 1) {
    const start = performance.now();
    lastResult = query();
    timings.push(performance.now() - start);
  }

  timings.sort((left, right) => left - right);
  const p95 = percentile(timings, 95);
  const outlierThreshold = p95 * 2;

  return {
    median: percentile(timings, 50),
    p95,
    p99: percentile(timings, 99),
    min: timings[0] ?? 0,
    max: timings[timings.length - 1] ?? 0,
    outliers: timings.filter((value) => value > outlierThreshold).length,
    lastResult
  };
}

export function percentile(values, percentileValue) {
  const index = Math.ceil((percentileValue / 100) * values.length) - 1;
  return values[Math.max(0, Math.min(values.length - 1, index))] ?? 0;
}

export function getByPath(source, path) {
  return path.split(".").reduce((current, segment) => {
    if (current == null || typeof current !== "object") {
      return undefined;
    }

    return current[segment];
  }, source);
}

export function stringifyForSearch(value) {
  if (value == null) {
    return "";
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    return value.map(stringifyForSearch).join(" ");
  }

  if (typeof value === "object") {
    return Object.values(value).map(stringifyForSearch).join(" ");
  }

  return String(value);
}

export function applyFilters(items, filters) {
  if (!filters) {
    return items;
  }

  return items.filter((item) =>
    Object.entries(filters).every(([path, expected]) => matchesFilterValue(getByPath(item, path), expected))
  );
}

export function paginate(items, page = 1, limit = items.length) {
  const safePage = Math.max(1, Math.floor(page));
  const safeLimit = Math.max(1, Math.floor(limit));
  const start = (safePage - 1) * safeLimit;
  return items.slice(start, start + safeLimit);
}

export function buildFacets(items, facets = []) {
  const result = {};

  for (const facet of facets) {
    const counts = {};

    for (const item of items) {
      for (const value of flattenFacetValue(getByPath(item, facet))) {
        counts[value] = (counts[value] ?? 0) + 1;
      }
    }

    result[facet] = counts;
  }

  return result;
}

export function toResult(items, options = {}, extra = {}) {
  const total = items.length;
  const page = options.page ?? 1;
  const limit = options.limit ?? total;
  const pageItems = options.limit ? paginate(items, page, limit) : items;

  return {
    items: pageItems,
    total,
    page,
    limit,
    totalPages: total === 0 ? 0 : Math.ceil(total / Math.max(1, limit)),
    facets: options.facets?.length ? buildFacets(items, options.facets) : undefined,
    ...extra
  };
}

export function formatMs(value) {
  return value.toFixed(3);
}

function matchesFilterValue(actual, expected) {
  if (isFilterOperator(expected)) {
    if ("min" in expected || "max" in expected) {
      const comparable = toComparable(actual);
      if (comparable == null) {
        return false;
      }

      if (expected.min !== undefined && comparable < toComparable(expected.min)) {
        return false;
      }

      if (expected.max !== undefined && comparable > toComparable(expected.max)) {
        return false;
      }
    }

    if ("contains" in expected && !containsValue(actual, expected.contains)) {
      return false;
    }

    if (expected.containsAny && !expected.containsAny.some((value) => containsValue(actual, value))) {
      return false;
    }

    if (expected.containsAll && !expected.containsAll.every((value) => containsValue(actual, value))) {
      return false;
    }

    if ("eq" in expected && actual !== expected.eq) {
      return false;
    }

    return true;
  }

  return actual === expected;
}

function isFilterOperator(value) {
  return value && typeof value === "object" && !Array.isArray(value) && !(value instanceof Date);
}

function containsValue(actual, expected) {
  return Array.isArray(actual) ? actual.includes(expected) : actual === expected;
}

function toComparable(value) {
  if (value instanceof Date) {
    return value.getTime();
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }

  if (typeof value === "string") {
    const number = Number(value);
    return Number.isFinite(number) && value.trim() !== "" ? number : value;
  }

  return null;
}

function flattenFacetValue(value) {
  if (value == null) {
    return [];
  }

  if (Array.isArray(value)) {
    return value.flatMap(flattenFacetValue);
  }

  if (value instanceof Date) {
    return [value.toISOString()];
  }

  if (typeof value === "object") {
    return [JSON.stringify(value)];
  }

  return [String(value)];
}
