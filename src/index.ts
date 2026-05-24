export type FieldWeights = Record<string, number>;
export type BuiltInSearchLocale = "default" | "tr" | "az" | "en" | "de" | "fr" | "es" | "pt" | "it";
export type SearchLocale = BuiltInSearchLocale | readonly BuiltInSearchLocale[] | CustomNormalizer;
export type CustomNormalizer = (value: unknown, caseSensitive: boolean) => string;
type TextNormalizer = (value: unknown) => string;

export interface SmartSearchConfig {
  fields: FieldWeights;
  threshold?: number;
  caseSensitive?: boolean;
  locale?: SearchLocale;
}

export type SortDirection = "asc" | "desc";
export type SortMode = "auto" | "number" | "string" | "date";

export interface SortOption {
  field: string;
  direction?: SortDirection;
  mode?: SortMode;
}

export type RangeBoundary = number | string | Date;

export interface FilterOperator {
  eq?: unknown;
  min?: RangeBoundary;
  max?: RangeBoundary;
  contains?: unknown;
  containsAny?: readonly unknown[];
  containsAll?: readonly unknown[];
}

export type FilterValue = string | number | boolean | null | Date | FilterOperator;
export type FilterMap = Record<string, FilterValue>;

export interface QueryOptions {
  filters?: FilterMap;
  where?: WhereClause;
  sort?: SortOption | readonly SortOption[];
  page?: number;
  limit?: number;
  facets?: readonly string[];
  includeMeta?: boolean;
  includeMatches?: boolean;
  explain?: boolean;
}

export interface ScoreEntry {
  index: number;
  score: number;
  bestField?: string;
  fieldScores: Record<string, number>;
  matches?: MatchRange[];
  explanation?: ScoreExplanation;
}

export type FacetResult = Record<string, Record<string, number>>;

export interface QueryResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  scores: ScoreEntry[];
  facets?: FacetResult;
}

export interface MatchRange {
  field: string;
  score: number;
  queryToken: string;
  matchedText: string;
  indices: [number, number];
}

export interface ScoreExplanation {
  fields: Record<string, FieldScoreExplanation>;
  filters: FilterExplanation[];
}

export interface FieldScoreExplanation {
  weight: number;
  weightFactor: number;
  rawScore: number;
  weightedScore: number;
}

export interface FilterExplanation {
  path: string;
  passed: boolean;
  reason: string;
}

export interface SuggestOptions {
  filters?: FilterMap;
  where?: WhereClause;
  limit?: number;
  threshold?: number;
}

export interface Suggestion {
  suggestion: string;
  score: number;
  count: number;
  fields: string[];
}

export type WhereClause = WhereGroup | WherePredicateMap;

export interface WhereGroup {
  $and?: readonly WhereClause[];
  $or?: readonly WhereClause[];
  $not?: WhereClause;
}

export type WherePredicateMap = Record<string, WherePredicate>;

export interface WherePredicate {
  eq?: unknown;
  in?: readonly unknown[];
  notIn?: readonly unknown[];
  min?: RangeBoundary;
  max?: RangeBoundary;
  gt?: RangeBoundary;
  gte?: RangeBoundary;
  lt?: RangeBoundary;
  lte?: RangeBoundary;
  contains?: unknown;
  containsAny?: readonly unknown[];
  containsAll?: readonly unknown[];
}

export interface SmartSearchIndexSnapshot {
  version: 1;
  configHash: string;
  itemCount: number;
  fields: FieldWeights;
  locale: string;
  indexes: {
    items: SnapshotItem[];
    tokenDictionary: SnapshotToken[];
  };
}

export interface SnapshotItem {
  index: number;
  fields: SnapshotField[];
}

export interface SnapshotField {
  path: string;
  text: string;
  rawText: string;
  rawMap: number[];
  weight: number;
  weightFactor: number;
  tokens: SnapshotTokenInfo[];
}

export interface SnapshotTokenInfo {
  value: string;
  start: number;
  end: number;
  rawText: string;
}

export interface SnapshotToken {
  normalized: string;
  suggestion: string;
  count: number;
  fields: string[];
  itemIndices: number[];
}

interface FieldConfig {
  path: string;
  weight: number;
  weightFactor: number;
}

interface TokenInfo {
  value: string;
  bigrams: string[];
  bigramSet: Set<string>;
  first: string;
  last: string;
  start: number;
  end: number;
  rawText?: string;
}

interface IndexedField {
  path: string;
  rawText: string;
  text: string;
  rawMap: number[];
  tokens: TokenInfo[];
  weight: number;
  weightFactor: number;
}

interface IndexedItem<T> {
  item: T;
  index: number;
  fields: IndexedField[];
}

interface QueryToken extends TokenInfo {}
type TokenScoreCache = Map<string, number>;
type FilterEntry = readonly [string, FilterValue];
type ItemIndexSet = Set<number>;

interface CompiledFilter {
  path: string;
  expected: FilterValue;
  expectedNormalized?: string;
  eqNormalized?: string;
  minComparable?: number | string | null;
  maxComparable?: number | string | null;
  containsNormalized?: string;
  containsAnyNormalized?: string[];
  containsAllNormalized?: string[];
}

interface MatchInfo<T> {
  item: T;
  index: number;
  score: number;
  bestField?: string;
  fieldScores: Record<string, number>;
  fieldDetails?: Record<string, FieldScoreExplanation>;
}

interface TokenDictionaryEntry {
  normalized: string;
  suggestion: string;
  itemIndices: Set<number>;
  fields: Set<string>;
  tokenInfo: TokenInfo;
}

const TURKISH_FOLD: Record<string, string> = {
  İ: "I",
  ı: "i",
  Ğ: "G",
  ğ: "g",
  Ş: "S",
  ş: "s",
  Ç: "C",
  ç: "c",
  Ü: "U",
  ü: "u",
  Ö: "O",
  ö: "o"
};

const AZERBAIJANI_FOLD: Record<string, string> = {
  ...TURKISH_FOLD,
  Ə: "E",
  ə: "e"
};

const GERMAN_FOLD: Record<string, string> = {
  Ä: "A",
  ä: "a",
  Ö: "O",
  ö: "o",
  Ü: "U",
  ü: "u",
  ẞ: "SS",
  ß: "ss"
};

const DIACRITIC_PATTERN = /[\u0300-\u036f]/g;
const TOKEN_PATTERN = /[\p{L}\p{N}]+/gu;
const OPERATOR_KEYS = new Set(["eq", "min", "max", "contains", "containsAny", "containsAll"]);
const PATH_SEGMENT_CACHE = new Map<string, string[]>();

export class SmartSearchEngine<T extends Record<string, unknown>> {
  private readonly data: readonly T[];
  private readonly fields: FieldConfig[];
  private readonly threshold: number;
  private readonly caseSensitive: boolean;
  private readonly locale: SearchLocale | undefined;
  private readonly localeDescriptor: string;
  private readonly configHash: string;
  private readonly normalizeText: TextNormalizer;
  private indexedItems: IndexedItem<T>[];
  private tokenDictionary: Map<string, TokenDictionaryEntry>;
  private readonly pathValueCache = new Map<string, unknown[]>();
  private readonly normalizedPathValueCache = new Map<string, string[][]>();
  private readonly exactIndexCache = new Map<string, Map<string, ItemIndexSet>>();
  private readonly rangeIndexCache = new Map<string, Array<{ value: number | string; itemIndex: number }>>();
  private readonly arrayPathCache = new Map<string, boolean>();
  private readonly allItemIndices: ItemIndexSet;

  constructor(data: readonly T[], config: SmartSearchConfig, snapshot?: SmartSearchIndexSnapshot) {
    if (!Array.isArray(data)) {
      throw new TypeError("SmartSearchEngine data must be an array.");
    }

    this.fields = createFieldConfig(config.fields);
    this.threshold = clampScore(config.threshold ?? 0.6);
    this.caseSensitive = config.caseSensitive ?? false;
    this.locale = config.locale;
    this.localeDescriptor = describeLocale(config.locale);
    this.configHash = createConfigHash(config);
    this.normalizeText = createNormalizer(config.locale, this.caseSensitive);
    this.data = data;
    this.allItemIndices = new Set(data.map((_, index) => index));

    if (snapshot) {
      validateSnapshot(snapshot, data.length, this.configHash);
      this.indexedItems = restoreIndexedItems(data, snapshot.indexes.items);
      this.tokenDictionary = restoreTokenDictionary(snapshot.indexes.tokenDictionary);
    } else {
      this.indexedItems = data.map((item, index) => this.indexItem(item, index));
      this.tokenDictionary = this.buildTokenDictionary();
    }
  }

  query(term?: string, options?: QueryOptions & { includeMeta?: false }): T[];
  query(term: string | undefined, options: QueryOptions & { includeMeta: true }): QueryResult<T>;
  query(term = "", options: QueryOptions = {}): T[] | QueryResult<T> {
    const normalizedTerm = this.normalizeText(term);
    const queryTokens = createQueryTokens(normalizedTerm);
    const tokenScoreCaches = queryTokens.map(() => new Map<string, number>());
    const hasSearchTerm = normalizedTerm.length > 0 && queryTokens.length > 0;
    const filters = this.compileFilters(options.filters);
    const candidateIndices = this.getCandidateIndices(filters, options.where);
    const candidateIsExhaustive = candidateIndices !== undefined &&
      this.filtersAreFullyIndexed(filters) &&
      this.whereIsFullyIndexed(options.where);
    const itemIndices = candidateIndices ? candidateIndices.values() : this.indexedItems.keys();
    const matches: MatchInfo<T>[] = [];

    for (const itemIndex of itemIndices) {
      const indexedItem = this.indexedItems[itemIndex];
      if (!indexedItem) {
        continue;
      }

      if (!candidateIsExhaustive && (!this.matchesFilters(indexedItem.index, filters) || !this.matchesWhere(indexedItem.index, options.where))) {
        continue;
      }

      if (!hasSearchTerm) {
        matches.push({
          item: indexedItem.item,
          index: indexedItem.index,
          score: 0,
          fieldScores: {}
        });
        continue;
      }

      const match = this.scoreItem(indexedItem, normalizedTerm, queryTokens, tokenScoreCaches);
      if (match && match.rawBestScore >= this.threshold) {
        matches.push({
          item: indexedItem.item,
          index: indexedItem.index,
          score: match.score,
          fieldScores: match.fieldScores,
          ...(match.fieldDetails ? { fieldDetails: match.fieldDetails } : {}),
          ...(match.bestField ? { bestField: match.bestField } : {})
        });
      }
    }

    const sorted = sortMatches(matches, options.sort, this.normalizeText);
    const total = sorted.length;
    const { page, limit, start, end, totalPages } = getPagination(total, options.page, options.limit);
    const pageMatches = sorted.slice(start, end);
    const items = pageMatches.map((match) => match.item);

    if (!options.includeMeta) {
      return items;
    }

    const result: QueryResult<T> = {
      items,
      total,
      page,
      limit,
      totalPages,
      scores: pageMatches.map(({ index, score, bestField, fieldScores }) => ({
        index,
        score,
        fieldScores,
        ...(bestField ? { bestField } : {})
      }))
    };

    if (options.includeMatches || options.explain) {
      result.scores = pageMatches.map((match) => {
        const entry: ScoreEntry = {
          index: match.index,
          score: match.score,
          fieldScores: match.fieldScores,
          ...(match.bestField ? { bestField: match.bestField } : {})
        };

        if (options.includeMatches && hasSearchTerm) {
          entry.matches = this.createMatchRanges(this.indexedItems[match.index]!, queryTokens);
        }

        if (options.explain) {
          entry.explanation = {
            fields: match.fieldDetails ?? {},
            filters: this.explainFilters(match.index, filters, options.where)
          };
        }

        return entry;
      });
    }

    if (options.facets?.length) {
      result.facets = this.buildFacets(sorted, options.facets);
    }

    return result;
  }

  suggest(partial: string, options: SuggestOptions = {}): Suggestion[] {
    const normalizedPartial = this.normalizeText(partial);
    const queryTokens = createQueryTokens(normalizedPartial);
    if (normalizedPartial.length === 0 || queryTokens.length === 0) {
      return [];
    }

    const threshold = clampScore(options.threshold ?? Math.max(0.35, this.threshold - 0.2));
    const limit = Math.max(1, Math.floor(options.limit ?? 10));
    const filters = this.compileFilters(options.filters);
    const candidateIndices = this.getCandidateIndices(filters, options.where);
    const candidateIsExhaustive = candidateIndices !== undefined &&
      this.filtersAreFullyIndexed(filters) &&
      this.whereIsFullyIndexed(options.where);
    const suggestions: Suggestion[] = [];
    const queryToken = queryTokens[0]!;

    for (const entry of this.tokenDictionary.values()) {
      let score = scoreToken(queryToken, entry.tokenInfo);
      if (entry.normalized.startsWith(normalizedPartial)) {
        score = Math.max(score, 1);
      } else if (entry.normalized.includes(normalizedPartial)) {
        score = Math.max(score, 0.86);
      }

      if (score < threshold) {
        continue;
      }

      const itemIndices = candidateIndices ? intersectSets(entry.itemIndices, candidateIndices) : entry.itemIndices;
      let count = 0;
      count = candidateIsExhaustive
        ? itemIndices.size
        : [...itemIndices].filter((itemIndex) => this.matchesFilters(itemIndex, filters) && this.matchesWhere(itemIndex, options.where)).length;

      if (count === 0) {
        continue;
      }

      suggestions.push({
        suggestion: entry.suggestion,
        score: roundScore(score),
        count,
        fields: [...entry.fields].sort()
      });
    }

    return suggestions
      .sort((left, right) => right.score - left.score || right.count - left.count || left.suggestion.localeCompare(right.suggestion))
      .slice(0, limit);
  }

  exportIndex(): SmartSearchIndexSnapshot {
    return {
      version: 1,
      configHash: this.configHash,
      itemCount: this.data.length,
      fields: Object.fromEntries(this.fields.map((field) => [field.path, field.weight])),
      locale: this.localeDescriptor,
      indexes: {
        items: this.indexedItems.map(snapshotIndexedItem),
        tokenDictionary: [...this.tokenDictionary.values()].map(snapshotTokenDictionaryEntry)
      }
    };
  }

  static fromIndex<TItem extends Record<string, unknown>>(
    data: readonly TItem[],
    snapshot: SmartSearchIndexSnapshot,
    config: SmartSearchConfig
  ): SmartSearchEngine<TItem> {
    return new SmartSearchEngine(data, config, snapshot);
  }

  private indexItem(item: T, index: number): IndexedItem<T> {
    return {
      item,
      index,
      fields: this.fields.map((field) => {
        const rawText = stringifyForSearch(getByPath(item, field.path));
        const normalized = normalizeWithMap(rawText, this.normalizeText);

        return {
          path: field.path,
          rawText,
          text: normalized.text,
          rawMap: normalized.rawMap,
          tokens: createTokenInfo(normalized.text, rawText, normalized.rawMap),
          weight: field.weight,
          weightFactor: field.weightFactor
        };
      })
    };
  }

  private scoreItem(
    indexedItem: IndexedItem<T>,
    queryText: string,
    queryTokens: readonly QueryToken[],
    tokenScoreCaches: readonly TokenScoreCache[]
  ): {
    score: number;
    rawBestScore: number;
    bestField?: string;
    fieldScores: Record<string, number>;
    fieldDetails: Record<string, FieldScoreExplanation>;
  } | null {
    let bestWeightedScore = 0;
    let rawBestScore = 0;
    let bestField: string | undefined;
    const fieldScores: Record<string, number> = {};
    const fieldDetails: Record<string, FieldScoreExplanation> = {};

    for (const field of indexedItem.fields) {
      const rawScore = scoreField(field, queryText, queryTokens, tokenScoreCaches);
      if (rawScore <= 0) {
        continue;
      }

      const weightedScore = rawScore * field.weightFactor;
      fieldScores[field.path] = roundScore(weightedScore);
      fieldDetails[field.path] = {
        weight: field.weight,
        weightFactor: roundScore(field.weightFactor),
        rawScore: roundScore(rawScore),
        weightedScore: roundScore(weightedScore)
      };

      if (rawScore > rawBestScore || (rawScore === rawBestScore && weightedScore > bestWeightedScore)) {
        rawBestScore = rawScore;
      }

      if (weightedScore > bestWeightedScore) {
        bestWeightedScore = weightedScore;
        bestField = field.path;
      }
    }

    if (rawBestScore === 0) {
      return null;
    }

    const result = {
      score: roundScore(bestWeightedScore),
      rawBestScore,
      fieldScores,
      fieldDetails
    };

    return bestField ? { ...result, bestField } : result;
  }

  private compileFilters(filters?: FilterMap): CompiledFilter[] | undefined {
    if (!filters) {
      return undefined;
    }

    return (Object.entries(filters) as FilterEntry[]).map(([path, expected]) => {
      const compiled: CompiledFilter = { path, expected };

      if (typeof expected === "string") {
        compiled.expectedNormalized = this.normalizeText(expected);
        return compiled;
      }

      if (isFilterOperator(expected)) {
        if (typeof expected.eq === "string") {
          compiled.eqNormalized = this.normalizeText(expected.eq);
        }

        if ("min" in expected) {
          compiled.minComparable = toComparable(expected.min);
        }

        if ("max" in expected) {
          compiled.maxComparable = toComparable(expected.max);
        }

        if ("contains" in expected) {
          compiled.containsNormalized = this.normalizeText(expected.contains);
        }

        if ("containsAny" in expected && expected.containsAny) {
          compiled.containsAnyNormalized = expected.containsAny.map((value) => this.normalizeText(value));
        }

        if ("containsAll" in expected && expected.containsAll) {
          compiled.containsAllNormalized = expected.containsAll.map((value) => this.normalizeText(value));
        }
      }

      return compiled;
    });
  }

  private matchesFilters(itemIndex: number, filters?: readonly CompiledFilter[]): boolean {
    if (!filters) {
      return true;
    }

    for (const filter of filters) {
      if (!this.matchesCompiledFilter(itemIndex, filter)) {
        return false;
      }
    }

    return true;
  }

  private matchesCompiledFilter(itemIndex: number, filter: CompiledFilter): boolean {
    const actual = this.getCachedPathValue(filter.path, itemIndex);

    if (filter.expectedNormalized !== undefined) {
      return typeof actual === "string"
        ? this.getCachedNormalizedPathValues(filter.path, itemIndex)[0] === filter.expectedNormalized
        : isEqual(actual, filter.expected, this.normalizeText);
    }

    if (!isFilterOperator(filter.expected)) {
      return isEqual(actual, filter.expected, this.normalizeText);
    }

    if ("eq" in filter.expected) {
      const eqMatches =
        filter.eqNormalized !== undefined && typeof actual === "string"
          ? this.getCachedNormalizedPathValues(filter.path, itemIndex)[0] === filter.eqNormalized
          : isEqual(actual, filter.expected.eq, this.normalizeText);

      if (!eqMatches) {
        return false;
      }
    }

    if ("min" in filter.expected || "max" in filter.expected) {
      const actualComparable = toComparable(actual);
      if (actualComparable == null) {
        return false;
      }

      if (filter.minComparable != null && actualComparable < filter.minComparable) {
        return false;
      }

      if (filter.maxComparable != null && actualComparable > filter.maxComparable) {
        return false;
      }
    }

    if (filter.containsNormalized !== undefined) {
      if (!matchesNormalizedContains(actual, this.getCachedNormalizedPathValues(filter.path, itemIndex), filter.containsNormalized)) {
        return false;
      }
    }

    if (filter.containsAnyNormalized) {
      const normalizedValues = this.getCachedNormalizedPathValues(filter.path, itemIndex);
      if (!filter.containsAnyNormalized.some((value) => matchesNormalizedContains(actual, normalizedValues, value))) {
        return false;
      }
    }

    if (filter.containsAllNormalized) {
      const normalizedValues = this.getCachedNormalizedPathValues(filter.path, itemIndex);
      if (!filter.containsAllNormalized.every((value) => matchesNormalizedContains(actual, normalizedValues, value))) {
        return false;
      }
    }

    return true;
  }

  private getCachedPathValue(path: string, itemIndex: number): unknown {
    let values = this.pathValueCache.get(path);

    if (!values) {
      values = this.data.map((item) => getByPath(item, path));
      this.pathValueCache.set(path, values);
    }

    return values[itemIndex];
  }

  private getCachedNormalizedPathValues(path: string, itemIndex: number): string[] {
    let values = this.normalizedPathValueCache.get(path);

    if (!values) {
      values = this.data.map((item) =>
        flattenFilterValue(getByPath(item, path)).map((value) => this.normalizeText(value))
      );
      this.normalizedPathValueCache.set(path, values);
    }

    return values[itemIndex] ?? [];
  }

  private buildTokenDictionary(): Map<string, TokenDictionaryEntry> {
    const dictionary = new Map<string, TokenDictionaryEntry>();

    for (const indexedItem of this.indexedItems) {
      for (const field of indexedItem.fields) {
        for (const token of field.tokens) {
          const key = token.value;
          let entry = dictionary.get(key);

          if (!entry) {
            entry = {
              normalized: key,
              suggestion: token.rawText || key,
              itemIndices: new Set<number>(),
              fields: new Set<string>(),
              tokenInfo: token
            };
            dictionary.set(key, entry);
          }

          entry.itemIndices.add(indexedItem.index);
          entry.fields.add(field.path);
        }
      }
    }

    return dictionary;
  }

  private createMatchRanges(indexedItem: IndexedItem<T>, queryTokens: readonly QueryToken[]): MatchRange[] {
    const matches: MatchRange[] = [];

    for (const queryToken of queryTokens) {
      for (const field of indexedItem.fields) {
        let bestToken: TokenInfo | undefined;
        let bestScore = 0;

        for (const fieldToken of field.tokens) {
          const score = scoreToken(queryToken, fieldToken);
          if (score > bestScore) {
            bestScore = score;
            bestToken = fieldToken;
          }
        }

        if (!bestToken || bestScore < this.threshold) {
          continue;
        }

        const rawStart = field.rawMap[bestToken.start] ?? bestToken.start;
        const rawEnd = (field.rawMap[Math.max(bestToken.end - 1, bestToken.start)] ?? rawStart) + 1;
        matches.push({
          field: field.path,
          score: roundScore(bestScore * field.weightFactor),
          queryToken: queryToken.value,
          matchedText: field.rawText.slice(rawStart, rawEnd),
          indices: [rawStart, rawEnd]
        });
      }
    }

    return matches.sort((left, right) => right.score - left.score || left.field.localeCompare(right.field));
  }

  private explainFilters(itemIndex: number, filters?: readonly CompiledFilter[], where?: WhereClause): FilterExplanation[] {
    const explanations: FilterExplanation[] = [];

    for (const filter of filters ?? []) {
      const passed = this.matchesCompiledFilter(itemIndex, filter);
      explanations.push({
        path: filter.path,
        passed,
        reason: passed ? "filter passed" : "filter failed"
      });
    }

    if (where) {
      const passed = this.matchesWhere(itemIndex, where);
      explanations.push({
        path: "$where",
        passed,
        reason: passed ? "where clause passed" : "where clause failed"
      });
    }

    return explanations;
  }

  private getCandidateIndices(filters?: readonly CompiledFilter[], where?: WhereClause): ItemIndexSet | undefined {
    let candidate: ItemIndexSet | undefined;

    for (const filter of filters ?? []) {
      const filterSet = this.getCandidateIndicesForFilter(filter);
      if (filterSet) {
        candidate = candidate ? intersectSets(candidate, filterSet) : new Set(filterSet);
      }
    }

    const whereSet = where ? this.getCandidateIndicesForWhere(where) : undefined;
    if (whereSet) {
      candidate = candidate ? intersectSets(candidate, whereSet) : new Set(whereSet);
    }

    return candidate;
  }

  private filtersAreFullyIndexed(filters?: readonly CompiledFilter[]): boolean {
    return (filters ?? []).every((filter) => this.filterIsFullyIndexed(filter));
  }

  private filterIsFullyIndexed(filter: CompiledFilter): boolean {
    if (filter.expectedNormalized !== undefined || !isFilterOperator(filter.expected)) {
      return true;
    }

    const containsIsIndexable = this.pathValuesAreArrays(filter.path);
    return (!("contains" in filter.expected) || containsIsIndexable) &&
      (!filter.expected.containsAny || containsIsIndexable) &&
      (!filter.expected.containsAll || containsIsIndexable);
  }

  private whereIsFullyIndexed(where?: WhereClause): boolean {
    if (!where) {
      return true;
    }

    if (isWhereGroup(where)) {
      return Boolean(
        (!where.$and || where.$and.every((clause) => this.whereIsFullyIndexed(clause))) &&
        (!where.$or || where.$or.every((clause) => this.whereIsFullyIndexed(clause))) &&
        (!where.$not || this.whereIsFullyIndexed(where.$not))
      );
    }

    return Object.entries(where as WherePredicateMap).every(([path, predicate]) => {
      const containsIsIndexable = this.pathValuesAreArrays(path);
      return (!("contains" in predicate) || containsIsIndexable) &&
        (!predicate.containsAny || containsIsIndexable) &&
        (!predicate.containsAll || containsIsIndexable);
    });
  }

  private getCandidateIndicesForFilter(filter: CompiledFilter): ItemIndexSet | undefined {
    if (filter.expectedNormalized !== undefined) {
      return this.getExactIndex(filter.path).get(stringIndexKey(filter.expectedNormalized));
    }

    if (!isFilterOperator(filter.expected)) {
      return this.getExactIndex(filter.path).get(indexKey(filter.expected, this.normalizeText));
    }

    let candidate: ItemIndexSet | undefined;

    if ("eq" in filter.expected) {
      candidate = this.getExactIndex(filter.path).get(indexKey(filter.expected.eq, this.normalizeText));
    }

    if (filter.containsNormalized !== undefined) {
      if (this.pathValuesAreArrays(filter.path)) {
        candidate = intersectOptional(candidate, this.getExactIndex(filter.path).get(stringIndexKey(filter.containsNormalized)));
      }
    }

    if (filter.containsAnyNormalized) {
      if (this.pathValuesAreArrays(filter.path)) {
        candidate = intersectOptional(candidate, unionIndexSets(filter.containsAnyNormalized.map((value) => this.getExactIndex(filter.path).get(stringIndexKey(value)))));
      }
    }

    if (filter.containsAllNormalized) {
      if (this.pathValuesAreArrays(filter.path)) {
        for (const value of filter.containsAllNormalized) {
          candidate = intersectOptional(candidate, this.getExactIndex(filter.path).get(stringIndexKey(value)));
        }
      }
    }

    if ("min" in filter.expected || "max" in filter.expected) {
      candidate = intersectOptional(candidate, this.getRangeCandidateIndices(filter.path, filter.minComparable, filter.maxComparable, true, true));
    }

    return candidate;
  }

  private getCandidateIndicesForWhere(where: WhereClause): ItemIndexSet | undefined {
    if (isWhereGroup(where)) {
      if (where.$and) {
        return where.$and.reduce<ItemIndexSet | undefined>((current, clause) => {
          const next = this.getCandidateIndicesForWhere(clause);
          return intersectOptional(current, next);
        }, undefined);
      }

      if (where.$or) {
        const sets = where.$or.map((clause) => this.getCandidateIndicesForWhere(clause));
        return sets.some((set) => !set) ? undefined : unionIndexSets(sets);
      }

      if (where.$not) {
        const excluded = this.getCandidateIndicesForWhere(where.$not);
        return excluded ? differenceSets(this.allItemIndices, excluded) : undefined;
      }
    }

    let candidate: ItemIndexSet | undefined;
    for (const [path, predicate] of Object.entries(where as WherePredicateMap)) {
      candidate = intersectOptional(candidate, this.getCandidateIndicesForWherePredicate(path, predicate));
    }

    return candidate;
  }

  private getCandidateIndicesForWherePredicate(path: string, predicate: WherePredicate): ItemIndexSet | undefined {
    let candidate: ItemIndexSet | undefined;
    const exactIndex = this.getExactIndex(path);

    if ("eq" in predicate) {
      candidate = exactIndex.get(indexKey(predicate.eq, this.normalizeText));
    }

    if (predicate.in) {
      candidate = intersectOptional(candidate, unionIndexSets(predicate.in.map((value) => exactIndex.get(indexKey(value, this.normalizeText)))));
    }

    if (predicate.notIn) {
      const excluded = unionIndexSets(predicate.notIn.map((value) => exactIndex.get(indexKey(value, this.normalizeText))));
      candidate = intersectOptional(candidate, differenceSets(this.allItemIndices, excluded));
    }

    if ("contains" in predicate) {
      if (this.pathValuesAreArrays(path)) {
        candidate = intersectOptional(candidate, exactIndex.get(indexKey(predicate.contains, this.normalizeText)));
      }
    }

    if (predicate.containsAny) {
      if (this.pathValuesAreArrays(path)) {
        candidate = intersectOptional(candidate, unionIndexSets(predicate.containsAny.map((value) => exactIndex.get(indexKey(value, this.normalizeText)))));
      }
    }

    if (predicate.containsAll) {
      if (this.pathValuesAreArrays(path)) {
        for (const value of predicate.containsAll) {
          candidate = intersectOptional(candidate, exactIndex.get(indexKey(value, this.normalizeText)));
        }
      }
    }

    const min = predicate.gte ?? predicate.min ?? predicate.gt;
    const max = predicate.lte ?? predicate.max ?? predicate.lt;
    if (min !== undefined || max !== undefined) {
      candidate = intersectOptional(
        candidate,
        this.getRangeCandidateIndices(path, toComparable(min), toComparable(max), predicate.gt === undefined, predicate.lt === undefined)
      );
    }

    return candidate;
  }

  private matchesWhere(itemIndex: number, where?: WhereClause): boolean {
    if (!where) {
      return true;
    }

    if (isWhereGroup(where)) {
      if (where.$and && !where.$and.every((clause) => this.matchesWhere(itemIndex, clause))) {
        return false;
      }

      if (where.$or && !where.$or.some((clause) => this.matchesWhere(itemIndex, clause))) {
        return false;
      }

      if (where.$not && this.matchesWhere(itemIndex, where.$not)) {
        return false;
      }

      return true;
    }

    for (const [path, predicate] of Object.entries(where as WherePredicateMap)) {
      if (!this.matchesWherePredicate(this.getCachedPathValue(path, itemIndex), predicate)) {
        return false;
      }
    }

    return true;
  }

  private matchesWherePredicate(actual: unknown, predicate: WherePredicate): boolean {
    if ("eq" in predicate && !isEqual(actual, predicate.eq, this.normalizeText)) {
      return false;
    }

    if (predicate.in && !predicate.in.some((value) => isEqual(actual, value, this.normalizeText))) {
      return false;
    }

    if (predicate.notIn && predicate.notIn.some((value) => isEqual(actual, value, this.normalizeText))) {
      return false;
    }

    if ("contains" in predicate && !containsValue(actual, predicate.contains, this.normalizeText)) {
      return false;
    }

    if (predicate.containsAny && !containsAny(actual, predicate.containsAny, this.normalizeText)) {
      return false;
    }

    if (predicate.containsAll && !containsAll(actual, predicate.containsAll, this.normalizeText)) {
      return false;
    }

    const comparable = toComparable(actual);
    if (predicate.gt !== undefined && (comparable == null || comparable <= toComparable(predicate.gt)!)) {
      return false;
    }

    if (predicate.gte !== undefined && (comparable == null || comparable < toComparable(predicate.gte)!)) {
      return false;
    }

    if (predicate.lt !== undefined && (comparable == null || comparable >= toComparable(predicate.lt)!)) {
      return false;
    }

    if (predicate.lte !== undefined && (comparable == null || comparable > toComparable(predicate.lte)!)) {
      return false;
    }

    if (!matchesRange(actual, predicate.min, predicate.max)) {
      return predicate.min === undefined && predicate.max === undefined;
    }

    return true;
  }

  private getExactIndex(path: string): Map<string, ItemIndexSet> {
    let index = this.exactIndexCache.get(path);
    if (index) {
      return index;
    }

    index = new Map<string, ItemIndexSet>();
    this.data.forEach((item, itemIndex) => {
      for (const value of flattenFilterValue(getByPath(item, path))) {
        const key = indexKey(value, this.normalizeText);
        let set = index!.get(key);
        if (!set) {
          set = new Set<number>();
          index!.set(key, set);
        }
        set.add(itemIndex);
      }
    });

    this.exactIndexCache.set(path, index);
    return index;
  }

  private pathValuesAreArrays(path: string): boolean {
    const cached = this.arrayPathCache.get(path);
    if (cached !== undefined) {
      return cached;
    }

    const isArrayPath = this.data.some((item) => getByPath(item, path) != null) &&
      this.data.every((item) => {
        const value = getByPath(item, path);
        return value == null || Array.isArray(value);
      });

    this.arrayPathCache.set(path, isArrayPath);
    return isArrayPath;
  }

  private getRangeCandidateIndices(
    path: string,
    min: number | string | null | undefined,
    max: number | string | null | undefined,
    includeMin: boolean,
    includeMax: boolean
  ): ItemIndexSet {
    let rangeIndex = this.rangeIndexCache.get(path);
    if (!rangeIndex) {
      rangeIndex = this.data
        .map((item, itemIndex) => ({ value: toComparable(getByPath(item, path)), itemIndex }))
        .filter((entry): entry is { value: number | string; itemIndex: number } => entry.value != null)
        .sort((left, right) => compareComparable(left.value, right.value));
      this.rangeIndexCache.set(path, rangeIndex);
    }

    const result = new Set<number>();
    for (const entry of rangeIndex) {
      if (min != null && (includeMin ? compareComparable(entry.value, min) < 0 : compareComparable(entry.value, min) <= 0)) {
        continue;
      }

      if (max != null && (includeMax ? compareComparable(entry.value, max) > 0 : compareComparable(entry.value, max) >= 0)) {
        continue;
      }

      result.add(entry.itemIndex);
    }

    return result;
  }

  private buildFacets(matches: readonly MatchInfo<T>[], paths: readonly string[]): FacetResult {
    const facets: FacetResult = {};

    for (const path of paths) {
      const counts: Record<string, number> = {};
      for (const match of matches) {
        const value = this.getCachedPathValue(path, match.index);
        for (const facetValue of flattenFacetValue(value)) {
          counts[facetValue] = (counts[facetValue] ?? 0) + 1;
        }
      }

      facets[path] = counts;
    }

    return facets;
  }
}

export function normalizeSearchText(
  value: unknown,
  caseSensitive = false,
  locale: BuiltInSearchLocale | readonly BuiltInSearchLocale[] = "tr"
): string {
  const rawText = String(value ?? "");
  const locales = Array.isArray(locale) ? locale : [locale];
  const text = locales.reduce((current, nextLocale) => normalizeForLocale(current, nextLocale), rawText);
  return caseSensitive ? text : text.toLowerCase();
}

function createNormalizer(locale: SearchLocale | undefined, caseSensitive: boolean): TextNormalizer {
  if (typeof locale === "function") {
    return (value) => locale(value, caseSensitive);
  }

  return (value) => normalizeSearchText(value, caseSensitive, locale ?? "tr");
}

function describeLocale(locale: SearchLocale | undefined): string {
  if (typeof locale === "function") {
    return "custom";
  }

  if (Array.isArray(locale)) {
    return locale.join(",");
  }

  return typeof locale === "string" ? locale : "tr";
}

function createConfigHash(config: SmartSearchConfig): string {
  return JSON.stringify({
    fields: Object.entries(config.fields).sort(([left], [right]) => left.localeCompare(right)),
    threshold: config.threshold ?? 0.6,
    caseSensitive: config.caseSensitive ?? false,
    locale: describeLocale(config.locale)
  });
}

function normalizeForLocale(text: string, locale: BuiltInSearchLocale): string {
  switch (locale) {
    case "tr":
      return text.replace(/[İıĞğŞşÇçÜüÖö]/g, (char) => TURKISH_FOLD[char] ?? char);
    case "az":
      return text.replace(/[İıĞğŞşÇçÜüÖöƏə]/g, (char) => AZERBAIJANI_FOLD[char] ?? char);
    case "de":
      return stripDiacritics(text.replace(/[ÄäÖöÜüẞß]/g, (char) => GERMAN_FOLD[char] ?? char));
    case "en":
    case "fr":
    case "es":
    case "pt":
    case "it":
      return stripDiacritics(text);
    case "default":
    default:
      return text;
  }
}

function stripDiacritics(text: string): string {
  return text.normalize("NFD").replace(DIACRITIC_PATTERN, "");
}

function normalizeWithMap(rawText: string, normalizeText: TextNormalizer): { text: string; rawMap: number[] } {
  let text = "";
  const rawMap: number[] = [];

  for (let index = 0; index < rawText.length; index += 1) {
    const normalized = normalizeText(rawText[index]);
    text += normalized;
    for (let normalizedIndex = 0; normalizedIndex < normalized.length; normalizedIndex += 1) {
      rawMap.push(index);
    }
  }

  return { text, rawMap };
}

function createFieldConfig(fields: FieldWeights): FieldConfig[] {
  const entries = Object.entries(fields)
    .filter(([, weight]) => Number.isFinite(weight) && weight > 0)
    .map(([path, weight]) => ({ path, weight }));

  if (entries.length === 0) {
    throw new Error("SmartSearchEngine requires at least one field with a positive weight.");
  }

  const maxWeight = Math.max(...entries.map((field) => field.weight));
  return entries.map((field) => ({
    ...field,
    weightFactor: field.weight / maxWeight
  }));
}

function stringifyForSearch(value: unknown): string {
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
    return Object.values(value as Record<string, unknown>).map(stringifyForSearch).join(" ");
  }

  return String(value);
}

function createQueryTokens(text: string): QueryToken[] {
  return createTokenInfo(text);
}

function createTokenInfo(text: string, rawText = text, rawMap?: readonly number[]): TokenInfo[] {
  const seen = new Set<string>();
  const tokens: TokenInfo[] = [];

  for (const match of text.matchAll(TOKEN_PATTERN)) {
    const value = match[0];
    if (seen.has(value)) {
      continue;
    }

    seen.add(value);
    const bigrams = createBigrams(value);
    const start = match.index ?? 0;
    const end = start + value.length;
    const rawStart = rawMap?.[start] ?? start;
    const rawEnd = (rawMap?.[Math.max(end - 1, start)] ?? rawStart) + 1;

    tokens.push({
      value,
      bigrams,
      bigramSet: new Set(bigrams),
      first: value[0] ?? "",
      last: value[value.length - 1] ?? "",
      start,
      end,
      rawText: rawText.slice(rawStart, rawEnd)
    });
  }

  return tokens;
}

function scoreField(
  field: IndexedField,
  queryText: string,
  queryTokens: readonly QueryToken[],
  tokenScoreCaches: readonly TokenScoreCache[]
): number {
  if (!field.text || field.tokens.length === 0) {
    return 0;
  }

  if (field.text === queryText) {
    return 1;
  }

  let bestScore = 0;
  if (field.text.includes(queryText)) {
    bestScore = Math.max(bestScore, substringScore(queryText.length, field.text.length));
  }

  let tokenTotal = 0;
  for (let queryTokenIndex = 0; queryTokenIndex < queryTokens.length; queryTokenIndex += 1) {
    const queryToken = queryTokens[queryTokenIndex]!;
    const tokenScoreCache = tokenScoreCaches[queryTokenIndex]!;
    let bestTokenScore = 0;

    for (const fieldToken of field.tokens) {
      let tokenScore = tokenScoreCache.get(fieldToken.value);
      if (tokenScore === undefined) {
        tokenScore = scoreToken(queryToken, fieldToken);
        tokenScoreCache.set(fieldToken.value, tokenScore);
      }

      if (tokenScore > bestTokenScore) {
        bestTokenScore = tokenScore;

        if (bestTokenScore === 1) {
          break;
        }
      }
    }

    tokenTotal += bestTokenScore;
    if (bestTokenScore > bestScore) {
      bestScore = bestTokenScore;
    }
  }

  if (queryTokens.length > 1) {
    bestScore = Math.max(bestScore, tokenTotal / queryTokens.length);
  }

  return clampScore(bestScore);
}

function scoreToken(queryToken: QueryToken, fieldToken: TokenInfo): number {
  if (queryToken.value === fieldToken.value) {
    return 1;
  }

  if (fieldToken.value.includes(queryToken.value) || queryToken.value.includes(fieldToken.value)) {
    const shorter = Math.min(queryToken.value.length, fieldToken.value.length);
    const longer = Math.max(queryToken.value.length, fieldToken.value.length);
    return clampScore(0.82 + (shorter / longer) * 0.16);
  }

  const dice = diceCoefficient(queryToken, fieldToken);
  const lengthDelta = Math.abs(queryToken.value.length - fieldToken.value.length);
  const sharesEdge = queryToken.first === fieldToken.first || queryToken.last === fieldToken.last;
  const shouldCheckLevenshtein =
    dice >= 0.35 ||
    (sharesEdge && lengthDelta <= 2) ||
    (dice > 0 && (queryToken.value.length <= 4 || fieldToken.value.length <= 4));

  if (!shouldCheckLevenshtein) {
    return dice;
  }

  return Math.max(dice, levenshteinSimilarity(queryToken.value, fieldToken.value));
}

function substringScore(queryLength: number, fieldLength: number): number {
  if (queryLength === 0 || fieldLength === 0) {
    return 0;
  }

  const coverage = queryLength / fieldLength;
  return clampScore(0.9 + Math.min(0.1, coverage * 0.1));
}

function createBigrams(value: string): string[] {
  if (value.length <= 1) {
    return [value];
  }

  const bigrams: string[] = [];
  for (let index = 0; index < value.length - 1; index += 1) {
    bigrams.push(value.slice(index, index + 2));
  }

  return bigrams;
}

function diceCoefficient(left: TokenInfo, right: TokenInfo): number {
  if (left.bigrams.length === 0 || right.bigrams.length === 0) {
    return 0;
  }

  let intersection = 0;
  const smaller = left.bigramSet.size <= right.bigramSet.size ? left.bigramSet : right.bigramSet;
  const larger = smaller === left.bigramSet ? right.bigramSet : left.bigramSet;

  for (const bigram of smaller) {
    if (larger.has(bigram)) {
      intersection += 1;
    }
  }

  return (2 * intersection) / (left.bigrams.length + right.bigrams.length);
}

function levenshteinSimilarity(left: string, right: string): number {
  if (left === right) {
    return 1;
  }

  const leftLength = left.length;
  const rightLength = right.length;
  if (leftLength === 0 || rightLength === 0) {
    return 0;
  }

  const previous = new Array<number>(rightLength + 1);
  const current = new Array<number>(rightLength + 1);

  for (let column = 0; column <= rightLength; column += 1) {
    previous[column] = column;
  }

  for (let row = 1; row <= leftLength; row += 1) {
    current[0] = row;

    for (let column = 1; column <= rightLength; column += 1) {
      const cost = left.charCodeAt(row - 1) === right.charCodeAt(column - 1) ? 0 : 1;
      current[column] = Math.min(
        current[column - 1]! + 1,
        previous[column]! + 1,
        previous[column - 1]! + cost
      );
    }

    for (let column = 0; column <= rightLength; column += 1) {
      previous[column] = current[column]!;
    }
  }

  return 1 - previous[rightLength]! / Math.max(leftLength, rightLength);
}

function flattenFilterValue(value: unknown): unknown[] {
  if (value == null) {
    return [];
  }

  if (Array.isArray(value)) {
    return value.flatMap(flattenFilterValue);
  }

  if (value instanceof Date) {
    return [value.toISOString()];
  }

  if (typeof value === "object") {
    return [JSON.stringify(value)];
  }

  return [value];
}

function matchesNormalizedContains(actual: unknown, normalizedValues: readonly string[], expected: string): boolean {
  if (Array.isArray(actual)) {
    return normalizedValues.includes(expected);
  }

  if (typeof actual === "string") {
    return normalizedValues[0]?.includes(expected) ?? false;
  }

  return normalizedValues.includes(expected);
}

function matchesFilterValue(actual: unknown, expected: FilterValue, normalizeText: TextNormalizer): boolean {
  if (isFilterOperator(expected)) {
    if ("eq" in expected && !isEqual(actual, expected.eq, normalizeText)) {
      return false;
    }

    if ("min" in expected || "max" in expected) {
      if (!matchesRange(actual, expected.min, expected.max)) {
        return false;
      }
    }

    if ("contains" in expected && !containsValue(actual, expected.contains, normalizeText)) {
      return false;
    }

    if (expected.containsAny && !containsAny(actual, expected.containsAny, normalizeText)) {
      return false;
    }

    if (expected.containsAll && !containsAll(actual, expected.containsAll, normalizeText)) {
      return false;
    }

    return true;
  }

  return isEqual(actual, expected, normalizeText);
}

function isFilterOperator(value: FilterValue): value is FilterOperator {
  if (!value || typeof value !== "object" || value instanceof Date || Array.isArray(value)) {
    return false;
  }

  return Object.keys(value).some((key) => OPERATOR_KEYS.has(key));
}

function matchesRange(actual: unknown, min?: RangeBoundary, max?: RangeBoundary): boolean {
  const actualComparable = toComparable(actual);
  if (actualComparable == null) {
    return false;
  }

  if (min !== undefined) {
    const minComparable = toComparable(min);
    if (minComparable == null || actualComparable < minComparable) {
      return false;
    }
  }

  if (max !== undefined) {
    const maxComparable = toComparable(max);
    if (maxComparable == null || actualComparable > maxComparable) {
      return false;
    }
  }

  return true;
}

function toComparable(value: unknown): number | string | null {
  if (value instanceof Date) {
    return value.getTime();
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }

  if (typeof value === "string") {
    const numeric = Number(value);
    if (Number.isFinite(numeric) && value.trim() !== "") {
      return numeric;
    }

    const timestamp = Date.parse(value);
    return Number.isNaN(timestamp) ? value : timestamp;
  }

  return null;
}

function containsAny(actual: unknown, expected: readonly unknown[], normalizeText: TextNormalizer): boolean {
  return expected.some((value) => containsValue(actual, value, normalizeText));
}

function containsAll(actual: unknown, expected: readonly unknown[], normalizeText: TextNormalizer): boolean {
  return expected.every((value) => containsValue(actual, value, normalizeText));
}

function containsValue(actual: unknown, expected: unknown, normalizeText: TextNormalizer): boolean {
  if (Array.isArray(actual)) {
    return actual.some((value) => isEqual(value, expected, normalizeText));
  }

  if (typeof actual === "string") {
    return normalizeText(actual).includes(normalizeText(expected));
  }

  return isEqual(actual, expected, normalizeText);
}

function isEqual(left: unknown, right: unknown, normalizeText: TextNormalizer): boolean {
  if (typeof left === "string" || typeof right === "string") {
    return normalizeText(left) === normalizeText(right);
  }

  if (left instanceof Date || right instanceof Date) {
    return toComparable(left) === toComparable(right);
  }

  return left === right;
}

function indexKey(value: unknown, normalizeText: TextNormalizer): string {
  if (typeof value === "string") {
    return stringIndexKey(normalizeText(value));
  }

  if (value instanceof Date) {
    return `date:${value.getTime()}`;
  }

  return `${typeof value}:${String(value)}`;
}

function stringIndexKey(value: string): string {
  return `string:${value}`;
}

function intersectSets(left: ReadonlySet<number>, right: ReadonlySet<number>): ItemIndexSet {
  const result = new Set<number>();
  const [smaller, larger] = left.size <= right.size ? [left, right] : [right, left];

  for (const value of smaller) {
    if (larger.has(value)) {
      result.add(value);
    }
  }

  return result;
}

function intersectOptional(left: ItemIndexSet | undefined, right: ItemIndexSet | undefined): ItemIndexSet | undefined {
  if (!left) {
    return right ? new Set(right) : undefined;
  }

  if (!right) {
    return left;
  }

  return intersectSets(left, right);
}

function unionIndexSets(sets: Array<ItemIndexSet | undefined>): ItemIndexSet {
  const result = new Set<number>();
  for (const set of sets) {
    for (const value of set ?? []) {
      result.add(value);
    }
  }

  return result;
}

function differenceSets(left: ReadonlySet<number>, right: ReadonlySet<number>): ItemIndexSet {
  const result = new Set<number>();
  for (const value of left) {
    if (!right.has(value)) {
      result.add(value);
    }
  }

  return result;
}

function compareComparable(left: number | string, right: number | string): number {
  if (typeof left === "number" && typeof right === "number") {
    return left - right;
  }

  return String(left).localeCompare(String(right));
}

function isWhereGroup(where: WhereClause): where is WhereGroup {
  return "$and" in where || "$or" in where || "$not" in where;
}

function sortMatches<T>(
  matches: MatchInfo<T>[],
  sortOption: QueryOptions["sort"],
  normalizeText: TextNormalizer
): MatchInfo<T>[] {
  const sorted = [...matches];
  const sorters = Array.isArray(sortOption) ? sortOption : sortOption ? [sortOption] : [];

  sorted.sort((left, right) => {
    for (const sorter of sorters) {
      const comparison = compareBySorter(left.item, right.item, sorter, normalizeText);
      if (comparison !== 0) {
        return comparison;
      }
    }

    if (left.score !== right.score) {
      return right.score - left.score;
    }

    return left.index - right.index;
  });

  return sorted;
}

function compareBySorter<T>(left: T, right: T, sorter: SortOption, normalizeText: TextNormalizer): number {
  const direction = sorter.direction ?? "asc";
  const comparison = compareValues(getByPath(left, sorter.field), getByPath(right, sorter.field), sorter.mode ?? "auto", normalizeText);
  return direction === "desc" ? comparison * -1 : comparison;
}

function compareValues(left: unknown, right: unknown, mode: SortMode, normalizeText: TextNormalizer): number {
  const leftMissing = left == null;
  const rightMissing = right == null;

  if (leftMissing || rightMissing) {
    if (leftMissing && rightMissing) {
      return 0;
    }

    return leftMissing ? 1 : -1;
  }

  if (mode === "number") {
    return compareNumberish(left, right);
  }

  if (mode === "date") {
    return compareDateish(left, right);
  }

  if (mode === "auto") {
    if (isNumberish(left) && isNumberish(right)) {
      return compareNumberish(left, right);
    }

    if (isDateish(left) && isDateish(right)) {
      return compareDateish(left, right);
    }
  }

  return normalizeText(left).localeCompare(normalizeText(right));
}

function compareNumberish(left: unknown, right: unknown): number {
  const leftNumber = Number(left);
  const rightNumber = Number(right);
  return leftNumber - rightNumber;
}

function compareDateish(left: unknown, right: unknown): number {
  return Number(toComparable(left)) - Number(toComparable(right));
}

function isNumberish(value: unknown): boolean {
  if (typeof value === "number") {
    return Number.isFinite(value);
  }

  return typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value));
}

function isDateish(value: unknown): boolean {
  return value instanceof Date || (typeof value === "string" && !Number.isNaN(Date.parse(value)));
}

function getPagination(total: number, pageInput?: number, limitInput?: number): {
  page: number;
  limit: number;
  start: number;
  end: number;
  totalPages: number;
} {
  const page = Math.max(1, Math.floor(pageInput ?? 1));
  const limit = limitInput == null ? total : Math.max(1, Math.floor(limitInput));
  const start = limitInput == null ? 0 : (page - 1) * limit;
  const end = limitInput == null ? total : start + limit;
  const totalPages = total === 0 ? 0 : Math.ceil(total / Math.max(1, limit));

  return { page, limit, start, end, totalPages };
}

function flattenFacetValue(value: unknown): string[] {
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

function snapshotIndexedItem<T>(indexedItem: IndexedItem<T>): SnapshotItem {
  return {
    index: indexedItem.index,
    fields: indexedItem.fields.map((field) => ({
      path: field.path,
      text: field.text,
      rawText: field.rawText,
      rawMap: field.rawMap,
      weight: field.weight,
      weightFactor: field.weightFactor,
      tokens: field.tokens.map((token) => ({
        value: token.value,
        start: token.start,
        end: token.end,
        rawText: token.rawText ?? token.value
      }))
    }))
  };
}

function snapshotTokenDictionaryEntry(entry: TokenDictionaryEntry): SnapshotToken {
  return {
    normalized: entry.normalized,
    suggestion: entry.suggestion,
    count: entry.itemIndices.size,
    fields: [...entry.fields],
    itemIndices: [...entry.itemIndices]
  };
}

function restoreIndexedItems<T extends Record<string, unknown>>(
  data: readonly T[],
  snapshotItems: readonly SnapshotItem[]
): IndexedItem<T>[] {
  return snapshotItems.map((snapshotItem) => ({
    item: data[snapshotItem.index]!,
    index: snapshotItem.index,
    fields: snapshotItem.fields.map((field) => ({
      path: field.path,
      rawText: field.rawText,
      text: field.text,
      rawMap: field.rawMap,
      weight: field.weight,
      weightFactor: field.weightFactor,
      tokens: field.tokens.map(restoreTokenInfo)
    }))
  }));
}

function restoreTokenDictionary(snapshotTokens: readonly SnapshotToken[]): Map<string, TokenDictionaryEntry> {
  const dictionary = new Map<string, TokenDictionaryEntry>();

  for (const token of snapshotTokens) {
    dictionary.set(token.normalized, {
      normalized: token.normalized,
      suggestion: token.suggestion,
      itemIndices: new Set(token.itemIndices),
      fields: new Set(token.fields),
      tokenInfo: restoreTokenInfo({
        value: token.normalized,
        start: 0,
        end: token.normalized.length,
        rawText: token.suggestion
      })
    });
  }

  return dictionary;
}

function restoreTokenInfo(token: SnapshotTokenInfo): TokenInfo {
  const bigrams = createBigrams(token.value);
  return {
    value: token.value,
    bigrams,
    bigramSet: new Set(bigrams),
    first: token.value[0] ?? "",
    last: token.value[token.value.length - 1] ?? "",
    start: token.start,
    end: token.end,
    rawText: token.rawText
  };
}

function validateSnapshot(snapshot: SmartSearchIndexSnapshot, itemCount: number, configHash: string): void {
  if (snapshot.version !== 1) {
    throw new Error(`Unsupported SmartSearchEngine snapshot version: ${snapshot.version}`);
  }

  if (snapshot.itemCount !== itemCount) {
    throw new Error(`SmartSearchEngine snapshot item count mismatch: expected ${itemCount}, got ${snapshot.itemCount}.`);
  }

  if (snapshot.configHash !== configHash) {
    throw new Error("SmartSearchEngine snapshot config mismatch.");
  }
}

function getByPath(source: unknown, path: string): unknown {
  if (!path) {
    return undefined;
  }

  let segments = PATH_SEGMENT_CACHE.get(path);
  if (!segments) {
    segments = path.split(".");
    PATH_SEGMENT_CACHE.set(path, segments);
  }

  return segments.reduce<unknown>((current, segment) => {
    if (current == null || typeof current !== "object") {
      return undefined;
    }

    return (current as Record<string, unknown>)[segment];
  }, source);
}

function clampScore(value: number): number {
  if (value < 0) {
    return 0;
  }

  if (value > 1) {
    return 1;
  }

  return value;
}

function roundScore(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}
