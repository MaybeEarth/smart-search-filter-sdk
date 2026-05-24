import { describe, expect, it } from "vitest";
import { SmartSearchEngine, normalizeSearchText } from "../src/index";

interface Product {
  name: string;
  title: string;
  description: string;
  category: string;
  price: number;
  tags: string[];
  brand?: {
    name: string;
  };
  meta?: {
    rating: number;
  };
}

const products: Product[] = [
  {
    name: "Antep Lahmacun",
    title: "Antep Lahmacun",
    description: "İncecik hamurlu acılı klasik",
    category: "kebap",
    price: 75,
    tags: ["indirim", "acılı", "fırın"],
    brand: { name: "Usta Sofrası" },
    meta: { rating: 4.8 }
  },
  {
    name: "Urfa Kebap",
    title: "Urfa Kebap",
    description: "Lahmacun sevenler için hafif acılı alternatif",
    category: "kebap",
    price: 160,
    tags: ["ızgara", "popüler"],
    brand: { name: "Ocakbaşı" },
    meta: { rating: 4.5 }
  },
  {
    name: "Çıtır Tavuk Burger",
    title: "Çıtır Tavuk Burger",
    description: "Fast food menüsü",
    category: "fast-food",
    price: 120,
    tags: ["indirim", "burger"],
    brand: { name: "Şehir Burger" },
    meta: { rating: 4.1 }
  },
  {
    name: "Mercimek Çorbası",
    title: "Mercimek Çorbası",
    description: "Günlük sıcak çorba",
    category: "ev-yemegi",
    price: 45,
    tags: ["vejetaryen"],
    brand: { name: "Esnaf Lokantası" },
    meta: { rating: 4.2 }
  }
];

function createEngine() {
  return new SmartSearchEngine(products, {
    fields: {
      title: 10,
      name: 8,
      description: 2,
      tags: 5,
      "brand.name": 3
    },
    threshold: 0.6,
    caseSensitive: false
  });
}

describe("SmartSearchEngine", () => {
  it("normalizes Turkish characters and casing", () => {
    expect(normalizeSearchText("İSTANBUL ığüşçö")).toBe("istanbul igusco");
    expect(createEngine().query("citir")[0]?.name).toBe("Çıtır Tavuk Burger");
  });

  it("supports locale configuration while keeping Turkish as the default", () => {
    const defaultLocaleEngine = new SmartSearchEngine(products, {
      fields: { title: 10 },
      threshold: 0.9,
      locale: "default"
    });
    const customLocaleEngine = new SmartSearchEngine(products, {
      fields: { title: 10 },
      threshold: 0.9,
      locale: (value) => String(value ?? "").replace(/ß/g, "ss").toLowerCase()
    });

    expect(createEngine().query("citir")[0]?.name).toBe("Çıtır Tavuk Burger");
    expect(defaultLocaleEngine.query("citir")).toEqual([]);
    expect(customLocaleEngine.query("çitir")).toEqual([]);
  });

  it("supports built-in multilingual locale normalization", () => {
    const multilingualData = [
      { name: "München Frühstück" },
      { name: "Crème brûlée" },
      { name: "Jalapeño taco" },
      { name: "Açaí bowl" },
      { name: "İzmir köfte" },
      { name: "Ətli qutab" }
    ];
    const engine = new SmartSearchEngine(multilingualData, {
      fields: { name: 10 },
      threshold: 0.9,
      locale: ["tr", "az", "de", "fr", "es", "pt", "it"]
    });

    expect(normalizeSearchText("München", false, "de")).toBe("munchen");
    expect(normalizeSearchText("Crème brûlée", false, "fr")).toBe("creme brulee");
    expect(normalizeSearchText("İzmir München", false, ["tr", "de"])).toBe("izmir munchen");
    expect(engine.query("munchen")[0]?.name).toBe("München Frühstück");
    expect(engine.query("creme brulee")[0]?.name).toBe("Crème brûlée");
    expect(engine.query("jalapeno")[0]?.name).toBe("Jalapeño taco");
    expect(engine.query("acai")[0]?.name).toBe("Açaí bowl");
    expect(engine.query("izmir kofte")[0]?.name).toBe("İzmir köfte");
    expect(engine.query("etli qutab")[0]?.name).toBe("Ətli qutab");
  });

  it("matches fuzzy typos with the hybrid scorer", () => {
    const engine = createEngine();

    expect(engine.query("lahmcn").map((item) => item.name)).toContain("Antep Lahmacun");
    expect(engine.query("lahamcun").map((item) => item.name)).toContain("Antep Lahmacun");
  });

  it("uses field weights when ranking results", () => {
    const results = createEngine().query("lahmacun", { includeMeta: true });

    expect(results.items[0]?.name).toBe("Antep Lahmacun");
    expect(results.items[1]?.name).toBe("Urfa Kebap");
    expect(results.scores[0]?.score).toBeGreaterThan(results.scores[1]?.score ?? 0);
  });

  it("filters by exact match, range, and array contains", () => {
    const results = createEngine().query("", {
      filters: {
        category: "kebap",
        price: { min: 40, max: 100 },
        tags: { contains: "indirim" }
      }
    });

    expect(results).toHaveLength(1);
    expect(results[0]?.name).toBe("Antep Lahmacun");
  });

  it("supports containsAny and containsAll filters", () => {
    const engine = createEngine();

    expect(
      engine.query("", {
        filters: {
          tags: { containsAny: ["burger", "ızgara"] }
        }
      }).map((item) => item.name)
    ).toEqual(["Urfa Kebap", "Çıtır Tavuk Burger"]);

    expect(
      engine.query("", {
        filters: {
          tags: { containsAll: ["indirim", "acılı"] }
        }
      }).map((item) => item.name)
    ).toEqual(["Antep Lahmacun"]);
  });

  it("supports dot-path fields for search, filtering, and sorting", () => {
    const engine = createEngine();

    expect(engine.query("sofrasi")[0]?.name).toBe("Antep Lahmacun");

    const sorted = engine.query("", {
      filters: {
        "meta.rating": { min: 4.2 }
      },
      sort: {
        field: "meta.rating",
        direction: "desc",
        mode: "number"
      }
    });

    expect(sorted.map((item) => item.name)).toEqual(["Antep Lahmacun", "Urfa Kebap", "Mercimek Çorbası"]);
  });

  it("paginates results and returns metadata when requested", () => {
    const result = createEngine().query("", {
      page: 2,
      limit: 2,
      includeMeta: true
    });

    expect(result.items).toHaveLength(2);
    expect(result.total).toBe(4);
    expect(result.page).toBe(2);
    expect(result.limit).toBe(2);
    expect(result.totalPages).toBe(2);
    expect(result.scores).toHaveLength(2);
  });

  it("sorts explicitly before using relevance as a tie-breaker", () => {
    const results = createEngine().query("lahmacun", {
      sort: { field: "price", direction: "desc", mode: "number" }
    });

    expect(results.map((item) => item.name)).toEqual(["Urfa Kebap", "Antep Lahmacun"]);
  });

  it("builds requested facet counts before pagination", () => {
    const result = createEngine().query("", {
      facets: ["category", "tags"],
      page: 1,
      limit: 1,
      includeMeta: true
    });

    expect(result.items).toHaveLength(1);
    expect(result.facets?.category).toEqual({
      kebap: 2,
      "fast-food": 1,
      "ev-yemegi": 1
    });
    expect(result.facets?.tags.indirim).toBe(2);
  });

  it("returns match ranges and explanations when requested", () => {
    const result = createEngine().query("lahmcn", {
      includeMeta: true,
      includeMatches: true,
      explain: true,
      page: 1,
      limit: 1
    });

    expect(result.scores[0]?.matches?.[0]).toMatchObject({
      field: "title",
      queryToken: "lahmcn",
      matchedText: "Lahmacun"
    });
    expect(result.scores[0]?.matches?.[0]?.indices).toEqual([6, 14]);
    expect(result.scores[0]?.explanation?.fields.title.weight).toBe(10);
  });

  it("suggests typeahead values with filters", () => {
    const suggestions = createEngine().suggest("lahm", {
      filters: { category: "kebap" },
      limit: 3
    });

    expect(suggestions[0]).toMatchObject({
      suggestion: "Lahmacun",
      count: 2
    });
    expect(suggestions[0]?.fields).toContain("title");
  });

  it("supports boolean where clauses without replacing legacy filters", () => {
    const results = createEngine().query("", {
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
      },
      sort: { field: "price", direction: "asc", mode: "number" }
    });

    expect(results.map((item) => item.name)).toEqual(["Antep Lahmacun", "Çıtır Tavuk Burger"]);
  });

  it("exports and restores a JSON-serializable index snapshot", () => {
    const engine = createEngine();
    const snapshot = JSON.parse(JSON.stringify(engine.exportIndex()));
    const restored = SmartSearchEngine.fromIndex(products, snapshot, {
      fields: {
        title: 10,
        name: 8,
        description: 2,
        tags: 5,
        "brand.name": 3
      },
      threshold: 0.6,
      caseSensitive: false
    });

    expect(restored.query("lahmcn").map((item) => item.name)).toEqual(engine.query("lahmcn").map((item) => item.name));
    expect(restored.suggest("lahm")[0]?.suggestion).toBe(engine.suggest("lahm")[0]?.suggestion);
  });

  it("returns an empty array when nothing matches the threshold", () => {
    expect(createEngine().query("sushi")).toEqual([]);
  });
});
