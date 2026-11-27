/**
 * Core domain types for the 5-layer reusable data architecture and
 * 6 explicit data representations:
 *   1. Original Source Metadata & Raw Rows
 *   2. Parsed Records
 *   3. Validated Records & Data Quality Report
 *   4. Cleaned Canonical Observations
 *   5. Filtered Subset & Summary
 *   6. Visualization-Ready Series & Suitability Decisions
 */

export type NutsLevel = 0 | 1 | 2 | 3;

export type GeoMatchStatus =
  | "matched_2024"
  | "matched_2021_legacy"
  | "supranational_aggregate"
  | "manual_mapped"
  | "unmatched";

export interface NutsCatalogEntry {
  code: string;
  countryCode: string;
  countryNameEn: string;
  level: NutsLevel;
  parentCode: string | null;
  nameLatin: string;
  nameNative: string;
  displayName: string;
  mountType: string | null;
  urbanType: string | null;
  coastType: string | null;
}

export interface NutsCatalogFile {
  vintage: string;
  year: number;
  authority: string;
  sourceUrl: string;
  fetchedAt: string;
  entryCount: number;
  levelCounts: Record<string, number>;
  entries: NutsCatalogEntry[];
}

export interface ManualGeoMappingEntry {
  displayName: string;
  countryCode: string | null;
  level: NutsLevel | null;
  notes?: string;
}

export interface GeoMatchResult {
  code: string;
  sourceLabel: string;
  status: GeoMatchStatus;
  matchedVintage: string | null;
  displayName: string;
  nameLatin: string | null;
  countryCode: string | null;
  countryNameEn: string | null;
  level: NutsLevel | null;
  parentCode: string | null;
  note: string | null;
}

export interface GeoVintageOverlapWarning {
  countryCode: string;
  countryName: string;
  year: number;
  legacyCodes: string[];
  currentCodes: string[];
  message: string;
}

export interface GeoValidationSummary {
  declaredVintage: string | null;
  inferredVintageNote: string;
  primaryCatalogVintage: string;
  fallbackCatalogVintage: string;
  totalDistinctGeoCodes: number;
  matchedPrimary2024Count: number;
  matchedFallback2021Count: number;
  supranationalAggregateCount: number;
  manualMappedCount: number;
  unmatchedCount: number;
  legacyCodes: Array<{
    code: string;
    sourceLabel: string;
    countryCode: string | null;
    years: number[];
    matchedVintage: string;
  }>;
  supranationalCodes: Array<{
    code: string;
    sourceLabel: string;
    years: number[];
    note: string;
  }>;
  unmatchedCodes: Array<{
    code: string;
    sourceLabel: string;
    rowCount: number;
  }>;
  overlapWarnings: GeoVintageOverlapWarning[];
}

export type MeasureScaleType = "ratio" | "interval";

export interface MeasureUnitMeta {
  code: string;
  label: string;
  shortLabel: string;
  unitSymbol: string;
  scaleType: MeasureScaleType;
  isAdditiveAcrossPlaces: boolean;
  isAdditiveAcrossMonths: boolean;
  isAdditiveAcrossParts: boolean;
  decimals: number;
  description: string;
}

export interface DatasetCategoryDimension {
  key: string;
  codeColumn: string;
  labelColumn?: string;
  displayName: string;
  totalCode?: string;
}

/**
 * Reusable adapter mapping source CSV columns to dataset-agnostic semantic roles.
 * Allows adding future compatible datasets without changing visualization code.
 */
export interface DatasetColumnMapping {
  id: string;
  name: string;
  description: string;
  geoCodeColumn: string;
  geoLabelColumn?: string;
  yearColumn: string;
  monthColumn?: string;
  monthLabelColumn?: string;
  unitColumn?: string;
  unitLabelColumn?: string;
  defaultUnitCode?: string;
  measureColumn: string;
  obsFlagColumn?: string;
  obsFlagLabelColumn?: string;
  confStatusColumn?: string;
  confStatusLabelColumn?: string;
  categoryDimensions: DatasetCategoryDimension[];
  keyColumns: string[];
}

/** Stage 2: Parsed row preserving exact raw string values. */
export interface ParsedCsvRow {
  rowIndex: number;
  raw: Record<string, string>;
}

/** Stage 3: Validation diagnostic attached to an individual row. */
export interface RowValidationIssue {
  rowIndex: number;
  field: string;
  severity: "error" | "warning" | "info";
  code:
    | "MISSING_REQUIRED"
    | "INVALID_NUMBER"
    | "INVALID_TIME"
    | "DUPLICATE_KEY"
    | "UNKNOWN_GEO"
    | "LEGACY_NUTS_CODE"
    | "SUPRANATIONAL_GEO"
    | "CONFIDENTIAL_SUPPRESSED"
    | "FLAGGED_OBSERVATION";
  message: string;
}

/** Stage 4: Cleaned, dataset-agnostic canonical observation record. */
export interface CanonicalObservation {
  id: string;
  rowIndex: number;
  geoCode: string;
  geoLabel: string;
  sourceGeoLabel: string;
  countryCode: string | null;
  countryName: string | null;
  nutsLevel: NutsLevel | null;
  parentGeoCode: string | null;
  geoMatchStatus: GeoMatchStatus;
  geoVintageMatched: string | null;
  year: number;
  monthCode: string; // "M01".."M12" or "TOTAL"
  monthNumber: number | null; // 1..12 or null for TOTAL
  monthLabel: string;
  periodKey: string; // "2024-07" or "2024-TOTAL"
  isAnnualTotal: boolean;
  unitCode: string;
  unitLabel: string;
  categories: Record<string, string>;
  categoryLabels: Record<string, string>;
  value: number | null;
  rawValue: string;
  isTrueZero: boolean;
  obsFlag: string | null;
  obsFlagLabel: string | null;
  confStatus: string | null;
  confStatusLabel: string | null;
}

export interface CleaningRuleLog {
  id: string;
  title: string;
  description: string;
  affectedRows: number;
}

export interface ColumnProfile {
  name: string;
  nonEmptyCount: number;
  emptyCount: number;
  distinctCount: number;
  inferredType: "string" | "number" | "integer" | "empty";
  sampleValues: string[];
}

export interface DataQualityReport {
  datasetId: string;
  datasetTitle: string;
  sourceFileName: string;
  sourceFileSizeBytes: number;
  isLosslessCompactSource: boolean;
  structureId: string | null;
  totalSourceRows: number;
  validCanonicalRows: number;
  droppedInvalidRows: number;
  duplicateKeyRows: number;
  invalidNumericRows: number;
  invalidTimeRows: number;
  missingValueRows: number;
  trueZeroRows: number;
  negativeValueRows: number;
  flaggedRowsByCode: Record<string, { label: string; count: number; missingCount: number }>;
  confRowsByCode: Record<string, { label: string; count: number; missingCount: number }>;
  emptyColumns: string[];
  constantColumns: Array<{ name: string; value: string }>;
  columnProfiles: ColumnProfile[];
  geoValidation: GeoValidationSummary;
  cleaningRules: CleaningRuleLog[];
  limitations: string[];
}

export interface CountryOption {
  code: string;
  name: string;
  availableLevels: NutsLevel[];
  availableYears: number[];
  regionCountsByLevel: Record<number, number>;
  hasLegacyNutsCodes: boolean;
}

export interface RegionOption {
  code: string;
  displayName: string;
  sourceLabel: string;
  countryCode: string | null;
  countryName: string | null;
  level: NutsLevel | null;
  parentCode: string | null;
  matchStatus: GeoMatchStatus;
  matchedVintage: string | null;
  availableYears: number[];
  observationCount: number;
}

export interface DimensionCatalog {
  countries: CountryOption[];
  regions: RegionOption[];
  availableLevels: NutsLevel[];
  years: number[];
  months: Array<{ code: string; label: string; monthNumber: number | null; isAnnualTotal: boolean }>;
  units: MeasureUnitMeta[];
  categories: Record<
    string,
    {
      displayName: string;
      totalCode?: string;
      options: Array<{ code: string; label: string; nonNullCount?: number }>;
    }
  >;
}

export type VisualizationIdiom =
  | "line"
  | "bar"
  | "grouped-bar"
  | "stacked-bar"
  | "map"
  | "table";

export type ComparisonMode = "places" | "residence" | "years";

export interface ExplorerQuery {
  datasetId?: string;
  countries: string[];
  nutsLevel: NutsLevel;
  regions: string[];
  years: number[];
  months: string[];
  unit: string;
  cResid: string;
  comparisonMode: ComparisonMode;
  includeEstimated: boolean;
  includeLowReliability: boolean;
  includeConfidential: boolean;
  includeLegacyNuts: boolean;
  search?: string;
  page?: number;
  pageSize?: number;
  sortBy?: "periodKey" | "geoCode" | "value" | "countryCode";
  sortDir?: "asc" | "desc";
  chartLimit?: number | "all";
  tableSearch?: string;
}

export interface VisualizationRecommendation {
  idiom: VisualizationIdiom;
  label: string;
  status: "recommended" | "available" | "disabled";
  reason: string;
  taskSupported: string;
}

export interface LineSeriesPoint {
  periodKey: string;
  year: number;
  monthNumber: number;
  monthCode: string;
  label: string;
  value: number | null;
  isTrueZero: boolean;
  obsFlag: string | null;
  obsFlagLabel: string | null;
  confStatus: string | null;
  confStatusLabel: string | null;
  geoCode: string;
  categoryCode: string;
}

export interface ChartLineSeries {
  seriesId: string;
  label: string;
  geoCode: string;
  countryCode: string | null;
  nutsLevel: NutsLevel | null;
  geoMatchStatus: GeoMatchStatus;
  categoryCode: string;
  points: LineSeriesPoint[];
  observedCount: number;
  missingCount: number;
  trueZeroCount: number;
  flaggedCount: number;
}

export interface ComparativeBarItem {
  key: string;
  label: string;
  geoCode: string;
  countryCode: string | null;
  geoMatchStatus: GeoMatchStatus;
  value: number | null;
  isTrueZero: boolean;
  observedMonths: number;
  missingMonths: number;
  flaggedCount: number;
  confidentialCount: number;
  periodDescription: string;
}

export interface BreakdownBarSegment {
  partKey: string;
  partLabel: string;
  value: number | null;
  isTrueZero: boolean;
  missingCount: number;
  flaggedCount: number;
}

export interface BreakdownBarGroup {
  groupKey: string;
  groupLabel: string;
  geoCode: string;
  countryCode: string | null;
  segments: BreakdownBarSegment[];
  totalValue: number | null;
}

export interface FilteredSummaryStats {
  totalMatchingRows: number;
  observedRows: number;
  missingRows: number;
  confidentialRows: number;
  estimatedRows: number;
  lowReliabilityRows: number;
  trueZeroRows: number;
  min: number | null;
  max: number | null;
  mean: number | null;
  sumIfAdditive: number | null;
  distinctGeoCount: number;
  distinctPeriodCount: number;
}

export interface AggregationDisclosure {
  method: "direct_observation" | "sum_additive" | "mean_monthly" | "annual_total_row";
  label: string;
  explanation: string;
  isAdditiveUnit: boolean;
}

export interface ExplorerQueryResponse {
  query: ExplorerQuery;
  unitMeta: MeasureUnitMeta;
  summary: FilteredSummaryStats;
  aggregation: AggregationDisclosure;
  warnings: string[];
  recommendations: VisualizationRecommendation[];
  lineChart: {
    periods: Array<{ periodKey: string; year: number; monthNumber: number; label: string }>;
    series: ChartLineSeries[];
  };
  barChart: {
    items: ComparativeBarItem[];
    aggregationNote: string;
  };
  breakdownChart: {
    breakdownDimension: string;
    breakdownLabel: string;
    partLabels: Array<{ key: string; label: string }>;
    groups: BreakdownBarGroup[];
    canStack: boolean;
    stackDisabledReason: string | null;
    aggregationNote: string;
  };
  table: {
    rows: CanonicalObservation[];
    totalRows: number;
    page: number;
    pageSize: number;
    totalPages: number;
  };
}
