import Papa from "papaparse";
import type { CanonicalObservation, ParsedCsvRow } from "@/lib/types/data";

export interface CsvParseResult {
  originalHeaders: string[];
  normalizedHeaders: string[];
  rows: ParsedCsvRow[];
  parseErrors: Array<{ row: number | undefined; code: string; message: string }>;
}

/**
 * Layer 1 (Data Ingestion): Parses raw CSV text with PapaParse (RFC 4180).
 * Normalizes headers (BOM stripping + trimming) while preserving exact raw cell values.
 */
export function parseCsvText(csvText: string): CsvParseResult {
  const withoutBom = csvText.replace(/^\uFEFF/, "");

  const parsed = Papa.parse<string[]>(withoutBom, {
    header: false,
    skipEmptyLines: "greedy",
    dynamicTyping: false,
  });

  const parseErrors = parsed.errors.map((err) => ({
    row: err.row,
    code: err.code,
    message: err.message,
  }));

  const rawMatrix = parsed.data;
  if (rawMatrix.length === 0) {
    return {
      originalHeaders: [],
      normalizedHeaders: [],
      rows: [],
      parseErrors,
    };
  }

  const originalHeaders = (rawMatrix[0] ?? []).map((h) => String(h));
  const normalizedHeaders = originalHeaders.map((h) => h.trim());

  const rows: ParsedCsvRow[] = [];
  for (let i = 1; i < rawMatrix.length; i++) {
    const cells = rawMatrix[i] ?? [];
    const raw: Record<string, string> = {};
    for (let c = 0; c < normalizedHeaders.length; c++) {
      const header = normalizedHeaders[c];
      if (!header) continue;
      raw[header] = cells[c] ?? "";
    }
    rows.push({
      rowIndex: i + 1,
      raw,
    });
  }

  return {
    originalHeaders,
    normalizedHeaders,
    rows,
    parseErrors,
  };
}

export interface StrictNumericParseResult {
  kind: "missing" | "valid" | "invalid";
  value: number | null;
  raw: string;
}

/**
 * Strictly parses an observation value string.
 * - Empty / whitespace string or ":" -> { kind: "missing", value: null } (NEVER converted to 0)
 * - Finite numeric string -> { kind: "valid", value: number }
 * - Any non-numeric string -> { kind: "invalid", value: null }
 */
export function parseStrictNumber(rawInput: string | undefined | null): StrictNumericParseResult {
  const raw = rawInput ?? "";
  const trimmed = raw.trim();
  if (trimmed === "" || trimmed === ":") {
    return { kind: "missing", value: null, raw };
  }
  if (!/^[+-]?(\d+(\.\d+)?|\.\d+)([eE][+-]?\d+)?$/.test(trimmed)) {
    return { kind: "invalid", value: null, raw };
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num)) {
    return { kind: "invalid", value: null, raw };
  }
  return { kind: "valid", value: num, raw };
}

export interface ParsedTimeResult {
  valid: boolean;
  year: number | null;
  monthCode: string;
  monthNumber: number | null;
  periodKey: string;
  isAnnualTotal: boolean;
  error?: string;
}

const MONTH_NAMES: Record<number, string> = {
  1: "January",
  2: "February",
  3: "March",
  4: "April",
  5: "May",
  6: "June",
  7: "July",
  8: "August",
  9: "September",
  10: "October",
  11: "November",
  12: "December",
};

export function getMonthDisplayLabel(monthCode: string, fallback?: string): string {
  if (fallback && fallback.trim()) return fallback.trim();
  if (monthCode === "TOTAL") return "Total (Annual)";
  const match = /^M(0[1-9]|1[0-2])$/.exec(monthCode);
  if (match && match[1]) {
    return MONTH_NAMES[Number(match[1])] ?? monthCode;
  }
  return monthCode;
}

/**
 * Parses Eurostat temporal fields supporting both:
 * 1. Separate year + month columns: TIME_PERIOD="2024", month="M07" | "TOTAL"
 * 2. Combined ISO monthly TIME_PERIOD: TIME_PERIOD="2024-07" (month column omitted)
 */
export function parseTimeFields(
  timePeriodRaw: string | undefined,
  monthRaw?: string | undefined
): ParsedTimeResult {
  const tp = (timePeriodRaw ?? "").trim();
  const mRaw = (monthRaw ?? "").trim().toUpperCase();

  const combinedMatch = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(tp);
  if (combinedMatch && combinedMatch[1] && combinedMatch[2]) {
    const year = Number(combinedMatch[1]);
    const monthNumber = Number(combinedMatch[2]);
    const monthCode = `M${combinedMatch[2]}`;
    return {
      valid: true,
      year,
      monthCode,
      monthNumber,
      periodKey: `${year}-${combinedMatch[2]}`,
      isAnnualTotal: false,
    };
  }

  const yearMatch = /^(\d{4})$/.exec(tp);
  if (!yearMatch || !yearMatch[1]) {
    return {
      valid: false,
      year: null,
      monthCode: mRaw || "UNKNOWN",
      monthNumber: null,
      periodKey: tp,
      isAnnualTotal: false,
      error: `Invalid TIME_PERIOD "${tp}" (expected YYYY or YYYY-MM).`,
    };
  }
  const year = Number(yearMatch[1]);

  if (!mRaw || mRaw === "TOTAL") {
    return {
      valid: true,
      year,
      monthCode: "TOTAL",
      monthNumber: null,
      periodKey: `${year}-TOTAL`,
      isAnnualTotal: true,
    };
  }

  const mCodeMatch = /^M?(0?[1-9]|1[0-2])$/.exec(mRaw);
  if (mCodeMatch && mCodeMatch[1]) {
    const monthNumber = Number(mCodeMatch[1]);
    const padded = String(monthNumber).padStart(2, "0");
    return {
      valid: true,
      year,
      monthCode: `M${padded}`,
      monthNumber,
      periodKey: `${year}-${padded}`,
      isAnnualTotal: false,
    };
  }

  return {
    valid: false,
    year,
    monthCode: mRaw,
    monthNumber: null,
    periodKey: `${year}-${mRaw}`,
    isAnnualTotal: false,
    error: `Invalid month code "${mRaw}" (expected M01..M12 or TOTAL).`,
  };
}

/**
 * Exports cleaned/filtered canonical observations to RFC 4180 CSV.
 * Missing values remain empty strings (""), NEVER coerced to "0".
 */
export function exportObservationsToCsv(rows: CanonicalObservation[]): string {
  const flatRows = rows.map((r) => ({
    geo_code: r.geoCode,
    geo_label: r.geoLabel,
    source_geo_label: r.sourceGeoLabel,
    country_code: r.countryCode ?? "",
    country_name: r.countryName ?? "",
    nuts_level: r.nutsLevel !== null ? `NUTS ${r.nutsLevel}` : "Non-NUTS",
    geo_match_status: r.geoMatchStatus,
    geo_vintage: r.geoVintageMatched ?? "",
    year: r.year,
    month_code: r.monthCode,
    month_label: r.monthLabel,
    period_key: r.periodKey,
    c_resid: r.categories.c_resid ?? "",
    c_resid_label: r.categoryLabels.c_resid ?? "",
    unit_code: r.unitCode,
    unit_label: r.unitLabel,
    obs_value: r.value === null ? "" : String(r.value),
    is_true_zero: r.isTrueZero ? "true" : "false",
    obs_flag: r.obsFlag ?? "",
    obs_flag_label: r.obsFlagLabel ?? "",
    conf_status: r.confStatus ?? "",
    conf_status_label: r.confStatusLabel ?? "",
  }));

  return Papa.unparse(flatRows, {
    quotes: false,
    newline: "\r\n",
  });
}
