import { z } from "zod";
import type { DatasetColumnMapping, MeasureUnitMeta } from "@/lib/types/data";

/**
 * Authoritative unit metadata for Eurostat tour_occ_nin2m and compatible datasets.
 * Explicitly encodes additivity so visualization suitability checks never allow
 * stacking percentages, densities, or growth rates.
 */
export const MEASURE_UNIT_CATALOG: Record<string, MeasureUnitMeta> = {
  NR: {
    code: "NR",
    label: "Number (Tourist nights)",
    shortLabel: "Nights (NR)",
    unitSymbol: "nights",
    scaleType: "ratio",
    isAdditiveAcrossPlaces: true,
    isAdditiveAcrossMonths: true,
    isAdditiveAcrossParts: true,
    decimals: 0,
    description:
      "Raw count of nights spent at tourist accommodation establishments (hotels, short-stay, camping). Additive across non-overlapping regions, months, and DOM+FOR residence parts.",
  },
  P_THAB: {
    code: "P_THAB",
    label: "Per thousand inhabitants",
    shortLabel: "Per 1,000 inh.",
    unitSymbol: "nights / 1k inh.",
    scaleType: "ratio",
    isAdditiveAcrossPlaces: false,
    isAdditiveAcrossMonths: true,
    isAdditiveAcrossParts: false,
    decimals: 1,
    description:
      "Tourism intensity normalized by resident population (nights per 1,000 inhabitants). Not additive across regions or stacked categories.",
  },
  P_KM2: {
    code: "P_KM2",
    label: "Per square kilometre",
    shortLabel: "Per km²",
    unitSymbol: "nights / km²",
    scaleType: "ratio",
    isAdditiveAcrossPlaces: false,
    isAdditiveAcrossMonths: true,
    isAdditiveAcrossParts: false,
    decimals: 1,
    description:
      "Spatial tourism density (nights per km² of land area). Not additive across regions or stacked categories.",
  },
  PC_TOT: {
    code: "PC_TOT",
    label: "Percentage of total",
    shortLabel: "% of total",
    unitSymbol: "%",
    scaleType: "ratio",
    isAdditiveAcrossPlaces: false,
    isAdditiveAcrossMonths: false,
    isAdditiveAcrossParts: false,
    decimals: 2,
    description:
      "Percentage share of total nights (0%–100%). Cannot be summed across regions or arbitrary subsets.",
  },
  PCH_PRE: {
    code: "PCH_PRE",
    label: "Percentage change on previous period",
    shortLabel: "% change (YoY)",
    unitSymbol: "%",
    scaleType: "interval",
    isAdditiveAcrossPlaces: false,
    isAdditiveAcrossMonths: false,
    isAdditiveAcrossParts: false,
    decimals: 2,
    description:
      "Period-over-period percentage change (diverging around 0%; includes extreme post-2020 COVID-19 rebound values up to +100,869%). Never additive.",
  },
};

export function getMeasureUnitMeta(code: string, fallbackLabel?: string): MeasureUnitMeta {
  const known = MEASURE_UNIT_CATALOG[code];
  if (known) return known;
  return {
    code,
    label: fallbackLabel?.trim() || code,
    shortLabel: code,
    unitSymbol: code,
    scaleType: "ratio",
    isAdditiveAcrossPlaces: false,
    isAdditiveAcrossMonths: false,
    isAdditiveAcrossParts: false,
    decimals: 2,
    description: `Custom unit "${code}" (${fallbackLabel ?? "unclassified additivity"}). Treated conservatively as non-additive.`,
  };
}

export const EUROSTAT_OBS_FLAG_LABELS: Record<string, string> = {
  e: "estimated",
  u: "low reliability",
  p: "provisional",
  b: "break in time series",
  d: "definition differs",
  n: "not significant",
  s: "Eurostat estimate",
  z: "not applicable",
};

export const EUROSTAT_CONF_STATUS_LABELS: Record<string, string> = {
  C: "confidential",
  D: "secondary confidentiality set by the sender",
  F: "free (free for publication)",
  N: "not for publication, restricted for internal use only",
};

export const EUROSTAT_RESIDENCE_LABELS: Record<string, string> = {
  TOTAL: "Total",
  DOM: "Domestic country",
  FOR: "Foreign country",
};

/** Default reusable column mapping for Eurostat SDMX-CSV 2.0 tourism files. */
export const EUROSTAT_SDMX_TOURISM_MAPPING: DatasetColumnMapping = {
  id: "eurostat-sdmx-2.0-tour-occ-nin2m",
  name: "Eurostat SDMX-CSV 2.0 (Regional Monthly Tourism)",
  description:
    "Maps Eurostat SDMX-CSV 2.0 paired code/label columns (geo, TIME_PERIOD, month, c_resid, unit, OBS_VALUE, OBS_FLAG, CONF_STATUS) to canonical visualization roles.",
  geoCodeColumn: "geo",
  geoLabelColumn: "Geopolitical entity (reporting)",
  yearColumn: "TIME_PERIOD",
  monthColumn: "month",
  monthLabelColumn: "Month",
  unitColumn: "unit",
  unitLabelColumn: "Unit of measure",
  measureColumn: "OBS_VALUE",
  obsFlagColumn: "OBS_FLAG",
  obsFlagLabelColumn: "Observation status (Flag) V2 structure",
  confStatusColumn: "CONF_STATUS",
  confStatusLabelColumn: "Confidentiality status (flag)",
  categoryDimensions: [
    {
      key: "c_resid",
      codeColumn: "c_resid",
      labelColumn: "Country of residence",
      displayName: "Guest Country of Residence",
      totalCode: "TOTAL",
    },
  ],
  keyColumns: ["freq", "c_resid", "nace_r2", "month", "unit", "geo", "TIME_PERIOD"],
};

/** Mapping for the lossless compact pre-indexed CSV bundled for Vercel deployment. */
export const COMPACT_EUROSTAT_MAPPING: DatasetColumnMapping = {
  id: "eurostat-compact-tour-occ-nin2m",
  name: "Eurostat Lossless Compact Index",
  description: "Code-only lossless projection of tour_occ_nin2m_linear_2_0.csv.",
  geoCodeColumn: "geo",
  yearColumn: "TIME_PERIOD",
  monthColumn: "month",
  unitColumn: "unit",
  measureColumn: "OBS_VALUE",
  obsFlagColumn: "OBS_FLAG",
  confStatusColumn: "CONF_STATUS",
  categoryDimensions: [
    {
      key: "c_resid",
      codeColumn: "c_resid",
      displayName: "Guest Country of Residence",
      totalCode: "TOTAL",
    },
  ],
  keyColumns: ["c_resid", "month", "unit", "geo", "TIME_PERIOD"],
};

export const DatasetColumnMappingSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  geoCodeColumn: z.string().min(1),
  geoLabelColumn: z.string().optional(),
  yearColumn: z.string().min(1),
  monthColumn: z.string().optional(),
  monthLabelColumn: z.string().optional(),
  unitColumn: z.string().optional(),
  unitLabelColumn: z.string().optional(),
  defaultUnitCode: z.string().optional(),
  measureColumn: z.string().min(1),
  obsFlagColumn: z.string().optional(),
  obsFlagLabelColumn: z.string().optional(),
  confStatusColumn: z.string().optional(),
  confStatusLabelColumn: z.string().optional(),
  categoryDimensions: z.array(
    z.object({
      key: z.string().min(1),
      codeColumn: z.string().min(1),
      labelColumn: z.string().optional(),
      displayName: z.string().min(1),
      totalCode: z.string().optional(),
    })
  ),
  keyColumns: z.array(z.string().min(1)),
});

export interface MappingDetectionResult {
  ok: boolean;
  mapping: DatasetColumnMapping | null;
  missingRequiredColumns: string[];
  notes: string[];
}

/**
 * Validates that incoming CSV headers satisfy a supported column mapping.
 * Never silently assumes arbitrary CSVs match Eurostat's schema.
 */
export function detectCompatibleMapping(
  normalizedHeaders: string[],
  customMapping?: DatasetColumnMapping
): MappingDetectionResult {
  const headerSet = new Set(normalizedHeaders);
  const candidate = customMapping ?? EUROSTAT_SDMX_TOURISM_MAPPING;

  const requiredCols = [
    candidate.geoCodeColumn,
    candidate.yearColumn,
    candidate.measureColumn,
  ];
  const missing = requiredCols.filter((c) => !headerSet.has(c));

  if (missing.length > 0) {
    return {
      ok: false,
      mapping: null,
      missingRequiredColumns: missing,
      notes: [
        `Required columns missing for "${candidate.name}": ${missing.join(", ")}.`,
        "Supported schemas require geographic code (geo), temporal field (TIME_PERIOD), and numeric observation (OBS_VALUE). Arbitrary non-Eurostat CSVs require a custom column mapping adapter.",
      ],
    };
  }

  const presentCategories = candidate.categoryDimensions.filter((dim) =>
    headerSet.has(dim.codeColumn)
  );
  const presentKeys = candidate.keyColumns.filter((k) => headerSet.has(k));

  const adapted: DatasetColumnMapping = {
    ...candidate,
    geoLabelColumn:
      candidate.geoLabelColumn && headerSet.has(candidate.geoLabelColumn)
        ? candidate.geoLabelColumn
        : undefined,
    monthColumn:
      candidate.monthColumn && headerSet.has(candidate.monthColumn)
        ? candidate.monthColumn
        : undefined,
    monthLabelColumn:
      candidate.monthLabelColumn && headerSet.has(candidate.monthLabelColumn)
        ? candidate.monthLabelColumn
        : undefined,
    unitColumn:
      candidate.unitColumn && headerSet.has(candidate.unitColumn)
        ? candidate.unitColumn
        : undefined,
    unitLabelColumn:
      candidate.unitLabelColumn && headerSet.has(candidate.unitLabelColumn)
        ? candidate.unitLabelColumn
        : undefined,
    defaultUnitCode: headerSet.has(candidate.unitColumn ?? "") ? undefined : "NR",
    obsFlagColumn:
      candidate.obsFlagColumn && headerSet.has(candidate.obsFlagColumn)
        ? candidate.obsFlagColumn
        : undefined,
    obsFlagLabelColumn:
      candidate.obsFlagLabelColumn && headerSet.has(candidate.obsFlagLabelColumn)
        ? candidate.obsFlagLabelColumn
        : undefined,
    confStatusColumn:
      candidate.confStatusColumn && headerSet.has(candidate.confStatusColumn)
        ? candidate.confStatusColumn
        : undefined,
    confStatusLabelColumn:
      candidate.confStatusLabelColumn && headerSet.has(candidate.confStatusLabelColumn)
        ? candidate.confStatusLabelColumn
        : undefined,
    categoryDimensions: presentCategories,
    keyColumns:
      presentKeys.length > 0
        ? presentKeys
        : [
            candidate.geoCodeColumn,
            candidate.yearColumn,
            ...(candidate.monthColumn && headerSet.has(candidate.monthColumn)
              ? [candidate.monthColumn]
              : []),
            ...(candidate.unitColumn && headerSet.has(candidate.unitColumn)
              ? [candidate.unitColumn]
              : []),
            ...presentCategories.map((d) => d.codeColumn),
          ],
  };

  const notes: string[] = [];
  if (!adapted.monthColumn) {
    notes.push("No separate month column found; expecting YYYY-MM or annual YYYY in TIME_PERIOD.");
  }
  if (!adapted.unitColumn) {
    notes.push("No unit column found; defaulting measure unit to NR.");
  }

  return {
    ok: true,
    mapping: adapted,
    missingRequiredColumns: [],
    notes,
  };
}
