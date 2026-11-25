import {
  loadNutsCatalogs,
  validateDatasetGeography,
  type DatasetGeoObservationSummary,
  type LoadedNutsCatalogs,
} from "@/lib/geography/nutsCatalog";
import { buildDimensionCatalog } from "@/lib/pipeline/dimensionBuilder";
import {
  getMonthDisplayLabel,
  parseCsvText,
  parseStrictNumber,
  parseTimeFields,
} from "@/lib/pipeline/csvParser";
import {
  detectCompatibleMapping,
  EUROSTAT_CONF_STATUS_LABELS,
  EUROSTAT_OBS_FLAG_LABELS,
  EUROSTAT_RESIDENCE_LABELS,
  getMeasureUnitMeta,
} from "@/lib/pipeline/mapping";
import type {
  CanonicalObservation,
  CleaningRuleLog,
  ColumnProfile,
  DataQualityReport,
  DatasetColumnMapping,
  DimensionCatalog,
  ManualGeoMappingEntry,
  RowValidationIssue,
} from "@/lib/types/data";

export { buildDimensionCatalog };

export interface RunPipelineOptions {
  datasetId: string;
  datasetTitle?: string;
  sourceFileName: string;
  sourceFileSizeBytes: number;
  isLosslessCompactSource?: boolean;
  declaredNutsVintage?: string | null;
  customMapping?: DatasetColumnMapping;
  manualGeoMappings?: Record<string, ManualGeoMappingEntry>;
  catalogs?: LoadedNutsCatalogs;
  dictionaries?: {
    geoLabels?: Record<string, string>;
    unitLabels?: Record<string, string>;
    residenceLabels?: Record<string, string>;
    monthLabels?: Record<string, string>;
    flagLabels?: Record<string, string>;
    confLabels?: Record<string, string>;
  };
  sourceHeadersOverride?: string[];
  emptyColumnsOverride?: Record<string, number>;
  structureIdOverride?: string | null;
}

export interface PipelineSuccessResult {
  ok: true;
  mapping: DatasetColumnMapping;
  qualityReport: DataQualityReport;
  observations: CanonicalObservation[];
  dimensions: DimensionCatalog;
  issuesSample: RowValidationIssue[];
}

export interface PipelineErrorResult {
  ok: false;
  error: string;
  missingRequiredColumns: string[];
  notes: string[];
}

export type PipelineResult = PipelineSuccessResult | PipelineErrorResult;

/**
 * Layers 1–3 end-to-end pipeline:
 *   Original CSV -> Parsed Rows -> Validated Rows (Pre-Cleaning Report)
 *   -> Cleaned Canonical Observations + Dimension Catalog
 */
export function runDataPipelineFromCsv(
  csvText: string,
  options: RunPipelineOptions
): PipelineResult {
  const parsed = parseCsvText(csvText);
  if (parsed.normalizedHeaders.length === 0) {
    return {
      ok: false,
      error: "The supplied CSV file is empty or has no header row.",
      missingRequiredColumns: [],
      notes: [],
    };
  }

  const detected = detectCompatibleMapping(parsed.normalizedHeaders, options.customMapping);
  if (!detected.ok || !detected.mapping) {
    return {
      ok: false,
      error: `Incompatible CSV schema: missing required columns (${detected.missingRequiredColumns.join(", ")}).`,
      missingRequiredColumns: detected.missingRequiredColumns,
      notes: detected.notes,
    };
  }

  const mapping = detected.mapping;
  const catalogs = options.catalogs ?? loadNutsCatalogs();
  const dicts = options.dictionaries ?? {};

  const colNonEmpty: Record<string, number> = {};
  const colEmpty: Record<string, number> = {};
  const colDistinct: Record<string, Set<string>> = {};
  const colAllInt: Record<string, boolean> = {};
  const colAllNum: Record<string, boolean> = {};

  for (const h of parsed.normalizedHeaders) {
    colNonEmpty[h] = 0;
    colEmpty[h] = 0;
    colDistinct[h] = new Set<string>();
    colAllInt[h] = true;
    colAllNum[h] = true;
  }

  const geoSummaryMap = new Map<
    string,
    { code: string; sourceLabel: string; years: Set<number>; rowCount: number }
  >();

  for (const row of parsed.rows) {
    for (const h of parsed.normalizedHeaders) {
      const val = (row.raw[h] ?? "").trim();
      if (val === "") {
        colEmpty[h] = (colEmpty[h] ?? 0) + 1;
      } else {
        colNonEmpty[h] = (colNonEmpty[h] ?? 0) + 1;
        const set = colDistinct[h];
        if (set && set.size < 2000) set.add(val);
        if (colAllNum[h]) {
          const numCheck = parseStrictNumber(val);
          if (numCheck.kind !== "valid" || numCheck.value === null) {
            colAllNum[h] = false;
            colAllInt[h] = false;
          } else if (!Number.isInteger(numCheck.value)) {
            colAllInt[h] = false;
          }
        }
      }
    }

    const geoCode = (row.raw[mapping.geoCodeColumn] ?? "").trim();
    if (geoCode) {
      const sourceLabel =
        (mapping.geoLabelColumn ? row.raw[mapping.geoLabelColumn] : undefined)?.trim() ||
        dicts.geoLabels?.[geoCode] ||
        geoCode;
      const t = parseTimeFields(
        row.raw[mapping.yearColumn],
        mapping.monthColumn ? row.raw[mapping.monthColumn] : undefined
      );
      let entry = geoSummaryMap.get(geoCode);
      if (!entry) {
        entry = { code: geoCode, sourceLabel, years: new Set<number>(), rowCount: 0 };
        geoSummaryMap.set(geoCode, entry);
      }
      entry.rowCount++;
      if (t.valid && t.year !== null) entry.years.add(t.year);
    }
  }

  const geoSummaries: DatasetGeoObservationSummary[] = Array.from(geoSummaryMap.values()).map(
    (g) => ({
      code: g.code,
      sourceLabel: g.sourceLabel,
      years: Array.from(g.years),
      rowCount: g.rowCount,
    })
  );

  const geoValidationResult = validateDatasetGeography(
    geoSummaries,
    options.declaredNutsVintage ?? null,
    catalogs,
    options.manualGeoMappings ?? {}
  );

  const seenKeys = new Set<string>();
  const observations: CanonicalObservation[] = [];
  const issuesSample: RowValidationIssue[] = [];
  const pushIssue = (issue: RowValidationIssue) => {
    if (issuesSample.length < 250) issuesSample.push(issue);
  };

  let droppedInvalidRows = 0;
  let duplicateKeyRows = 0;
  let invalidNumericRows = 0;
  let invalidTimeRows = 0;
  let missingValueRows = 0;
  let trueZeroRows = 0;
  let negativeValueRows = 0;

  const flaggedRowsByCode: DataQualityReport["flaggedRowsByCode"] = {};
  const confRowsByCode: DataQualityReport["confRowsByCode"] = {};

  let structureId: string | null = options.structureIdOverride ?? null;
  let detectedTitle: string | null = options.datasetTitle ?? null;

  for (let i = 0; i < parsed.rows.length; i++) {
    const row = parsed.rows[i]!;
    if (!structureId && row.raw["STRUCTURE_ID"]) {
      structureId = row.raw["STRUCTURE_ID"].trim();
    }
    if (!detectedTitle && row.raw["STRUCTURE_NAME"]) {
      detectedTitle = row.raw["STRUCTURE_NAME"].trim();
    }

    const geoCode = (row.raw[mapping.geoCodeColumn] ?? "").trim();
    const timeRaw = row.raw[mapping.yearColumn];
    const monthRaw = mapping.monthColumn ? row.raw[mapping.monthColumn] : undefined;

    if (!geoCode || !(timeRaw ?? "").trim()) {
      droppedInvalidRows++;
      pushIssue({
        rowIndex: row.rowIndex,
        field: !geoCode ? mapping.geoCodeColumn : mapping.yearColumn,
        severity: "error",
        code: "MISSING_REQUIRED",
        message: `Row ${row.rowIndex} missing required ${!geoCode ? "geographic code" : "time period"}.`,
      });
      continue;
    }

    const parsedTime = parseTimeFields(timeRaw, monthRaw);
    if (!parsedTime.valid || parsedTime.year === null) {
      invalidTimeRows++;
      droppedInvalidRows++;
      pushIssue({
        rowIndex: row.rowIndex,
        field: mapping.yearColumn,
        severity: "error",
        code: "INVALID_TIME",
        message: parsedTime.error ?? `Row ${row.rowIndex} has invalid temporal values.`,
      });
      continue;
    }

    const parsedNum = parseStrictNumber(row.raw[mapping.measureColumn]);
    if (parsedNum.kind === "invalid") {
      invalidNumericRows++;
      droppedInvalidRows++;
      pushIssue({
        rowIndex: row.rowIndex,
        field: mapping.measureColumn,
        severity: "error",
        code: "INVALID_NUMBER",
        message: `Row ${row.rowIndex} has non-numeric ${mapping.measureColumn}: "${parsedNum.raw}".`,
      });
      continue;
    }

    const compositeKey = mapping.keyColumns
      .map((col) => (row.raw[col] ?? "").trim())
      .join("|");
    if (seenKeys.has(compositeKey)) {
      duplicateKeyRows++;
      pushIssue({
        rowIndex: row.rowIndex,
        field: mapping.keyColumns.join("+"),
        severity: "warning",
        code: "DUPLICATE_KEY",
        message: `Row ${row.rowIndex} duplicates composite key (${compositeKey}). Preserved as flagged anomaly rather than silently summed.`,
      });
    } else {
      seenKeys.add(compositeKey);
    }

    const unitCode = mapping.unitColumn
      ? (row.raw[mapping.unitColumn] ?? "").trim() || (mapping.defaultUnitCode ?? "NR")
      : (mapping.defaultUnitCode ?? "NR");
    const unitLabel =
      (mapping.unitLabelColumn ? row.raw[mapping.unitLabelColumn] : undefined)?.trim() ||
      dicts.unitLabels?.[unitCode] ||
      getMeasureUnitMeta(unitCode).label;

    const obsFlagRaw = mapping.obsFlagColumn ? (row.raw[mapping.obsFlagColumn] ?? "").trim() : "";
    const obsFlag = obsFlagRaw || null;
    const obsFlagLabel = obsFlag
      ? (mapping.obsFlagLabelColumn ? row.raw[mapping.obsFlagLabelColumn] : undefined)?.trim() ||
        dicts.flagLabels?.[obsFlag] ||
        EUROSTAT_OBS_FLAG_LABELS[obsFlag] ||
        obsFlag
      : null;

    const confRaw = mapping.confStatusColumn
      ? (row.raw[mapping.confStatusColumn] ?? "").trim()
      : "";
    const confStatus = confRaw || null;
    const confStatusLabel = confStatus
      ? (mapping.confStatusLabelColumn
          ? row.raw[mapping.confStatusLabelColumn]
          : undefined)?.trim() ||
        dicts.confLabels?.[confStatus] ||
        EUROSTAT_CONF_STATUS_LABELS[confStatus] ||
        confStatus
      : null;

    const value = parsedNum.value;
    const isTrueZero = value !== null && value === 0;

    if (value === null) {
      missingValueRows++;
    } else {
      if (isTrueZero) trueZeroRows++;
      if (value < 0) negativeValueRows++;
    }

    if (obsFlag) {
      const bucket = flaggedRowsByCode[obsFlag] ?? {
        label: obsFlagLabel ?? obsFlag,
        count: 0,
        missingCount: 0,
      };
      bucket.count++;
      if (value === null) bucket.missingCount++;
      flaggedRowsByCode[obsFlag] = bucket;
    }

    if (confStatus) {
      const bucket = confRowsByCode[confStatus] ?? {
        label: confStatusLabel ?? confStatus,
        count: 0,
        missingCount: 0,
      };
      bucket.count++;
      if (value === null) bucket.missingCount++;
      confRowsByCode[confStatus] = bucket;
    }

    const geoMatch = geoValidationResult.matchesByCode.get(geoCode);
    const sourceGeoLabel =
      (mapping.geoLabelColumn ? row.raw[mapping.geoLabelColumn] : undefined)?.trim() ||
      dicts.geoLabels?.[geoCode] ||
      geoCode;

    const categories: Record<string, string> = {};
    const categoryLabels: Record<string, string> = {};
    for (const dim of mapping.categoryDimensions) {
      const code = (row.raw[dim.codeColumn] ?? "").trim() || "TOTAL";
      const label =
        (dim.labelColumn ? row.raw[dim.labelColumn] : undefined)?.trim() ||
        (dim.key === "c_resid"
          ? dicts.residenceLabels?.[code] ?? EUROSTAT_RESIDENCE_LABELS[code]
          : undefined) ||
        code;
      categories[dim.key] = code;
      categoryLabels[dim.key] = label;
    }

    const monthLabel = getMonthDisplayLabel(
      parsedTime.monthCode,
      (mapping.monthLabelColumn ? row.raw[mapping.monthLabelColumn] : undefined)?.trim() ||
        dicts.monthLabels?.[parsedTime.monthCode]
    );

    observations.push({
      id: `${row.rowIndex}:${geoCode}:${parsedTime.periodKey}:${unitCode}:${categories.c_resid ?? ""}`,
      rowIndex: row.rowIndex,
      geoCode,
      geoLabel: geoMatch?.displayName ?? sourceGeoLabel,
      sourceGeoLabel,
      countryCode: geoMatch?.countryCode ?? null,
      countryName: geoMatch?.countryNameEn ?? null,
      nutsLevel: geoMatch?.level ?? null,
      parentGeoCode: geoMatch?.parentCode ?? null,
      geoMatchStatus: geoMatch?.status ?? "unmatched",
      geoVintageMatched: geoMatch?.matchedVintage ?? null,
      year: parsedTime.year,
      monthCode: parsedTime.monthCode,
      monthNumber: parsedTime.monthNumber,
      monthLabel,
      periodKey: parsedTime.periodKey,
      isAnnualTotal: parsedTime.isAnnualTotal,
      unitCode,
      unitLabel,
      categories,
      categoryLabels,
      value,
      rawValue: parsedNum.raw,
      isTrueZero,
      obsFlag,
      obsFlagLabel,
      confStatus,
      confStatusLabel,
    });
  }

  const columnProfiles: ColumnProfile[] = parsed.normalizedHeaders.map((h) => {
    const nonEmpty = colNonEmpty[h] ?? 0;
    const empty = colEmpty[h] ?? 0;
    const distinctSet = colDistinct[h] ?? new Set<string>();
    const inferredType: ColumnProfile["inferredType"] =
      nonEmpty === 0
        ? "empty"
        : colAllInt[h]
          ? "integer"
          : colAllNum[h]
            ? "number"
            : "string";
    return {
      name: h,
      nonEmptyCount: nonEmpty,
      emptyCount: empty,
      distinctCount: distinctSet.size,
      inferredType,
      sampleValues: Array.from(distinctSet).slice(0, 5),
    };
  });

  const emptyColumns = options.emptyColumnsOverride
    ? Object.entries(options.emptyColumnsOverride)
        .filter(([, emptyCount]) => emptyCount === parsed.rows.length)
        .map(([col]) => col)
    : columnProfiles.filter((c) => c.nonEmptyCount === 0).map((c) => c.name);

  const constantColumns = columnProfiles
    .filter((c) => c.nonEmptyCount > 0 && c.distinctCount === 1)
    .map((c) => ({ name: c.name, value: c.sampleValues[0] ?? "" }));

  const cleaningRules: CleaningRuleLog[] = [
    {
      id: "header-trim",
      title: "Header BOM & whitespace normalization",
      description:
        "Stripped UTF-8 BOM and trimmed header names without mutating raw cell strings.",
      affectedRows: parsed.rows.length,
    },
    {
      id: "null-preservation",
      title: "Preserve missing & confidential observations as null",
      description:
        "Empty OBS_VALUE cells (including confidential 'C' and low-reliability 'u' suppressions) remain null and are never coerced to 0.",
      affectedRows: missingValueRows,
    },
    {
      id: "flag-retention",
      title: "Retain & classify status/confidentiality flags",
      description:
        "Rows carrying Eurostat observation flags (e = estimated, u = low reliability) or confidentiality flags (C) are preserved and surfaced for user filtering.",
      affectedRows:
        Object.values(flaggedRowsByCode).reduce((acc, b) => acc + b.count, 0) +
        Object.values(confRowsByCode).reduce((acc, b) => acc + b.count, 0),
    },
    {
      id: "nuts-catalog-match",
      title: "Match geo codes against official GISCO NUTS 2024 + NUTS 2021",
      description:
        "Joined stable geo codes to bundled GISCO NUTS 2024 (primary) with explicit NUTS 2021 legacy fallback and non-NUTS reporting; unmatched codes are never silently dropped.",
      affectedRows: observations.length,
    },
    {
      id: "temporal-canonical",
      title: "Construct canonical period keys (YYYY-MM vs YYYY-TOTAL)",
      description:
        "Combined TIME_PERIOD and month into ordered period keys while keeping annual TOTAL rows separate from monthly M01–M12 series to prevent double-counting.",
      affectedRows: observations.length,
    },
  ];

  const limitations: string[] = [
    "NUTS regions are Eurostat statistical units and may not align with everyday provinces, states, or municipalities in every country.",
    "The 5 units (NR, P_THAB, P_KM2, PC_TOT, PCH_PRE) are mutually incompatible and are never aggregated together; stacked bars are permitted only for additive NR counts.",
  ];
  if (geoValidationResult.summary.matchedFallback2021Count > 0) {
    limitations.push(
      `Contains ${geoValidationResult.summary.matchedFallback2021Count} legacy NUTS 2021 region codes alongside NUTS 2024 codes; multi-year comparisons for affected NL/PT regions cross a boundary revision.`
    );
  }
  if (geoValidationResult.summary.overlapWarnings.length > 0) {
    limitations.push(geoValidationResult.summary.overlapWarnings[0]!.message);
  }
  if (negativeValueRows > 0) {
    limitations.push(
      `Contains ${negativeValueRows.toLocaleString("en-US")} negative values (expected for PCH_PRE period-over-period % changes, including extreme COVID-19 rebound spikes).`
    );
  }

  const qualityReport: DataQualityReport = {
    datasetId: options.datasetId,
    datasetTitle: detectedTitle ?? options.sourceFileName,
    sourceFileName: options.sourceFileName,
    sourceFileSizeBytes: options.sourceFileSizeBytes,
    isLosslessCompactSource: Boolean(options.isLosslessCompactSource),
    structureId,
    totalSourceRows: parsed.rows.length,
    validCanonicalRows: observations.length,
    droppedInvalidRows,
    duplicateKeyRows,
    invalidNumericRows,
    invalidTimeRows,
    missingValueRows,
    trueZeroRows,
    negativeValueRows,
    flaggedRowsByCode,
    confRowsByCode,
    emptyColumns,
    constantColumns,
    columnProfiles,
    geoValidation: geoValidationResult.summary,
    cleaningRules,
    limitations,
  };

  const dimensions = buildDimensionCatalog(observations, mapping);

  return {
    ok: true,
    mapping,
    qualityReport,
    observations,
    dimensions,
    issuesSample,
  };
}
