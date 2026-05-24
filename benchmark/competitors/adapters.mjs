import { createRequire } from "node:module";
import { gzipSync } from "node:zlib";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import Fuse from "fuse.js";
import MiniSearch from "minisearch";
import { Document } from "flexsearch";
import lunr from "lunr";
import { SmartSearchEngine } from "../../dist/index.js";
import {
  applyFilters,
  fieldWeights,
  getByPath,
  searchConfig,
  stringifyForSearch,
  toResult
} from "../shared.mjs";

const require = createRequire(import.meta.url);
const fields = Object.keys(fieldWeights);
const flexFields = fields.map((field) => field.replace(/\./g, "_"));

export const adapters = [
  {
    name: "SmartSearchEngine",
    packageName: "smart-search-filter-sdk",
    capability: "native fuzzy + native structured filters/facets/pagination",
    apiLines: 12,
    create(data) {
      const engine = new SmartSearchEngine(data, searchConfig);

      return {
        query(scenario) {
          return engine.query(scenario.term, {
            ...scenario.options,
            includeMeta: true
          });
        }
      };
    }
  },
  {
    name: "Fuse.js",
    packageName: "fuse.js",
    capability: "native fuzzy/weights/nested search; post-filtered facets/pagination",
    apiLines: 19,
    create(data) {
      const fuse = new Fuse(data, {
        keys: fields.map((name) => ({ name, weight: fieldWeights[name] })),
        includeScore: true,
        ignoreLocation: true,
        threshold: 0.6,
        shouldSort: true
      });

      return {
        query(scenario) {
          const found = scenario.term
            ? fuse.search(scenario.term).map((result) => result.item)
            : data;
          const filtered = applyFilters(found, scenario.options.filters);
          return toResult(filtered, scenario.options);
        }
      };
    }
  },
  {
    name: "MiniSearch",
    packageName: "minisearch",
    capability: "native fuzzy/boosted full-text; post-filtered structured facets/pagination",
    apiLines: 23,
    create(data) {
      const byId = new Map(data.map((item) => [String(item.id), item]));
      const miniSearch = new MiniSearch({
        fields,
        storeFields: ["id"],
        idField: "id",
        extractField: (document, fieldName) => stringifyForSearch(getByPath(document, fieldName))
      });

      miniSearch.addAll(data);

      return {
        query(scenario) {
          const found = scenario.term
            ? miniSearch
                .search(scenario.term, { fuzzy: 0.35, boost: fieldWeights })
                .map((result) => byId.get(String(result.id)))
                .filter(Boolean)
            : data;
          const filtered = applyFilters(found, scenario.options.filters);
          return toResult(filtered, scenario.options);
        }
      };
    }
  },
  {
    name: "FlexSearch",
    packageName: "flexsearch",
    capability: "native document/partial search; no typo-fuzzy in this adapter; post-filtered facets/pagination",
    apiLines: 25,
    create(data) {
      const byId = new Map(data.map((item) => [item.id, item]));
      const documentIndex = new Document({
        tokenize: "forward",
        document: {
          id: "id",
          index: flexFields
        }
      });

      for (const item of data) {
        documentIndex.add(flattenForFlexSearch(item));
      }

      return {
        query(scenario) {
          const found = scenario.term
            ? uniqueIdsFromFlexSearch(documentIndex.search(scenario.term)).map((id) => byId.get(id)).filter(Boolean)
            : data;
          const filtered = applyFilters(found, scenario.options.filters);
          return toResult(filtered, scenario.options);
        }
      };
    }
  },
  {
    name: "Lunr.js",
    packageName: "lunr",
    capability: "native BM25/fuzzy query syntax; post-filtered structured facets/pagination",
    apiLines: 26,
    create(data) {
      const byId = new Map(data.map((item) => [String(item.id), item]));
      const flattened = data.map((item) => flattenForLunr(item));
      const index = lunr(function buildIndex() {
        this.ref("id");
        for (const field of fields) {
          this.field(field, { boost: fieldWeights[field] });
        }

        for (const item of flattened) {
          this.add(item);
        }
      });

      return {
        query(scenario) {
          const found = scenario.term
            ? index
                .search(toLunrFuzzyQuery(scenario.term))
                .map((result) => byId.get(result.ref))
                .filter(Boolean)
            : data;
          const filtered = applyFilters(found, scenario.options.filters);
          return toResult(filtered, scenario.options);
        }
      };
    }
  }
];

export function packageGzipSize(packageName) {
  const filePath = packageName === "smart-search-filter-sdk"
    ? join(process.cwd(), "dist", "index.js")
    : require.resolve(packageName);

  return gzipSync(readFileSync(filePath)).length;
}

export function packageVersion(packageName) {
  if (packageName === "smart-search-filter-sdk") {
    return JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8")).version;
  }

  let directory = dirname(require.resolve(packageName));
  while (directory !== dirname(directory)) {
    const manifestPath = join(directory, "package.json");
    if (existsSync(manifestPath)) {
      return JSON.parse(readFileSync(manifestPath, "utf8")).version;
    }

    directory = dirname(directory);
  }

  return "unknown";
}

function flattenForFlexSearch(item) {
  const flattened = { id: item.id };
  for (const field of fields) {
    flattened[field.replace(/\./g, "_")] = stringifyForSearch(getByPath(item, field));
  }

  return flattened;
}

function flattenForLunr(item) {
  const flattened = { id: String(item.id) };
  for (const field of fields) {
    flattened[field] = stringifyForSearch(getByPath(item, field));
  }

  return flattened;
}

function uniqueIdsFromFlexSearch(results) {
  const ids = [];
  const seen = new Set();

  for (const fieldResult of results) {
    for (const id of fieldResult.result ?? []) {
      if (!seen.has(id)) {
        seen.add(id);
        ids.push(id);
      }
    }
  }

  return ids;
}

function toLunrFuzzyQuery(term) {
  return term
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => `${token}~2`)
    .join(" ");
}
