import Papa from "papaparse";
import readXlsxFile from "read-excel-file/browser";
import {
  buildCatalogMetadataSummary,
  validateDatasetGeography,
  type DatasetGeoObservationSummary,
  type LoadedNutsCatalogs,
} from "@/lib/geography/nutsMatcher";
import {
  getMonthDisplayLabel,
  parseStrictNumber,
  parseTimeFields,
} from "@/lib/pipeline/csvParser";
import { buildDimensionCatalog } from "@/lib/pipeline/dimensionBuilder";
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
  RowValidationIssue,
} from "@/lib/types/data";

export interface BrowserStreamResult {
  ok: true;
  datasetId: string;
  mapping: DatasetColumnMapping;
  qualityReport: DataQualityReport;
  observations: CanonicalObservation[];
  dimensions: DimensionCatalog;
  geographyCatalogs: ReturnType<typeof buildCatalogMetadataSummary>;
  issuesSample: RowValidationIssue[];
}

export interface BrowserStreamError {
  ok: false;
  error: string;
  missingRequiredColumns: string[];
  notes: string[];
}

function normalizeCellValue(cell: unknown): string {
  if (cell === null || cell === undefined) return "";
  if (cell instanceof Date) {
    return Number.isNaN(cell.getTime()) ? "" : cell.toISOString().slice(0, 10);
  }
  return String(cell);
}

export interface EurostatWideTsvSpec {
  dimNames: string[];
  timeHeaders: string[];
  geoColumn: string;
  unitColumn?: string;
  extraDimIndices: number[];
  hasExplicitResid: boolean;
  mapping: DatasetColumnMapping;
  syntheticHeaders: string[];
}

/**
 * Detects Eurostat bulk wide TSV headers like:
 *   "freq,worktime,wstatus,sex,nace_r2,geo\\TIME_PERIOD\t2008 \t2009 \t..."
 */
export function detectEurostatWideTsvHeader(headerRow: string[]): EurostatWideTsvSpec | null {
  if (headerRow.length < 2) return null;
  const col0 = (headerRow[0] ?? "").replace(/^\uFEFF/, "").trim();
  const slashIdx = col0.indexOf("\\");
  if (slashIdx === -1) return null;

  const leftDims = col0
    .slice(0, slashIdx)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (leftDims.length === 0) return null;

  const timeHeaders = headerRow.slice(1).map((t) => t.trim());
  const geoColumn =
    leftDims.find((d) => d.toLowerCase() === "geo") ??
    leftDims[leftDims.length - 1] ??
    "geo";
  const unitColumn = leftDims.find((d) => d.toLowerCase() === "unit");
  const hasExplicitResid = leftDims.includes("c_resid");
  const extraDimIndices = leftDims
    .map((d, idx) => ({ d, idx }))
    .filter(({ d }) => d !== geoColumn && d !== unitColumn && d !== "freq")
    .map(({ idx }) => idx);

  const syntheticHeaders = [
    ...leftDims,
    ...(hasExplicitResid || extraDimIndices.length === 0 ? [] : ["__dim_slice"]),
    "TIME_PERIOD",
    "OBS_VALUE",
    "OBS_FLAG",
    "CONF_STATUS",
  ];

  const categoryCol = hasExplicitResid
    ? "c_resid"
    : extraDimIndices.length > 0
      ? "__dim_slice"
      : undefined;

  const mapping: DatasetColumnMapping = {
    id: "eurostat-wide-tsv-auto",
    name: "Eurostat Bulk Wide TSV (Auto-Unpivoted)",
    description: `Unpivoted ${leftDims.length} dimension(s) across ${timeHeaders.length} time column(s).`,
    geoCodeColumn: geoColumn,
    yearColumn: "TIME_PERIOD",
    unitColumn,
    defaultUnitCode: unitColumn ? undefined : "NR",
    measureColumn: "OBS_VALUE",
    obsFlagColumn: "OBS_FLAG",
    confStatusColumn: "CONF_STATUS",
    categoryDimensions: categoryCol
      ? [
          {
            key: "c_resid",
            codeColumn: categoryCol,
            displayName: hasExplicitResid
              ? "Guest Country of Residence"
              : extraDimIndices.map((i) => leftDims[i]).join(" · "),
          },
        ]
      : [],
    keyColumns: [...leftDims, "TIME_PERIOD"],
  };

  return {
    dimNames: leftDims,
    timeHeaders,
    geoColumn,
    unitColumn,
    extraDimIndices,
    hasExplicitResid,
    mapping,
    syntheticHeaders,
  };
}

/** Parses a Eurostat wide TSV cell such as "123.4 p", ": c", ":u", ":", or "45.2". */
export function parseEurostatTsvCell(raw: string): { value: string; flag: string; conf: string } {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === ":") {
    return { value: "", flag: "", conf: "" };
  }
  const parts = trimmed.split(/\s+/);
  let valToken = parts[0] ?? "";
  let inlineFlags = "";
  if (valToken.startsWith(":")) {
    inlineFlags = valToken.slice(1);
    valToken = ":";
  }
  const flagToken = `${inlineFlags}${parts.slice(1).join("")}`.trim();
  const isConf = flagToken.toLowerCase().includes("c");
  const obsFlag = flagToken.replace(/c/gi, "").trim();
  return {
    value: valToken === ":" ? "" : valToken,
    flag: obsFlag,
    conf: isConf ? "C" : "",
  };
}

/**
 * Shared chunked row-matrix processor used by CSV, TSV, and Excel (.xlsx) ingestion.
 */
function createMatrixProcessor(
  fileName: string,
  fileSizeBytes: number,
  catalogs: LoadedNutsCatalogs,
  customMapping?: DatasetColumnMapping
) {
  let headers: string[] | null = null;
  let headerIdx: Record<string, number> = {};
  let mapping: DatasetColumnMapping | null = null;
  let schemaError: BrowserStreamError | null = null;

  const internPool = new Map<string, string>();
  const intern = (val: string): string => {
    let existing = internPool.get(val);
    if (existing === undefined) {
      if (internPool.size < 25_000) internPool.set(val, val);
      existing = val;
    }
    return existing;
  };

  const observations: CanonicalObservation[] = [];
  const issuesSample: RowValidationIssue[] = [];
  const seenKeys = new Set<string>();
  const geoSummaryMap = new Map<
    string,
    { code: string; sourceLabel: string; years: Set<number>; rowCount: number }
  >();

  let colNonEmpty: number[] = [];
  let colEmpty: number[] = [];
  let colDistinct: Array<Set<string>> = [];
  let colAllInt: boolean[] = [];
  let colAllNum: boolean[] = [];

  let totalSourceRows = 0;
  let droppedInvalidRows = 0;
  let duplicateKeyRows = 0;
  let invalidNumericRows = 0;
  let invalidTimeRows = 0;
  let missingValueRows = 0;
  let trueZeroRows = 0;
  let negativeValueRows = 0;
  const flaggedRowsByCode: DataQualityReport["flaggedRowsByCode"] = {};
  const confRowsByCode: DataQualityReport["confRowsByCode"] = {};

  let structureId: string | null = null;
  let detectedTitle: string | null = null;

  const pushIssue = (issue: RowValidationIssue) => {
    if (issuesSample.length < 250) issuesSample.push(issue);
  };

  function processRows(matrix: string[][]): boolean {
    if (schemaError) return false;
    if (matrix.length === 0) return true;

    let startRow = 0;
    if (!headers) {
      const rawHeaderRow = matrix[0] ?? [];
      headers = rawHeaderRow.map((h) => String(h).replace(/^\uFEFF/, "").trim());
      headerIdx = Object.fromEntries(headers.map((h, i) => [h, i]));
      startRow = 1;

      const detected = detectCompatibleMapping(headers, customMapping);
      if (!detected.ok || !detected.mapping) {
        schemaError = {
          ok: false,
          error: `Incompatible table schema: missing required columns (${detected.missingRequiredColumns.join(", ")}).`,
          missingRequiredColumns: detected.missingRequiredColumns,
          notes: detected.notes,
        };
        return false;
      }
      mapping = detected.mapping;
      colNonEmpty = headers.map(() => 0);
      colEmpty = headers.map(() => 0);
      colDistinct = headers.map(() => new Set<string>());
      colAllInt = headers.map(() => true);
      colAllNum = headers.map(() => true);
    }

    if (!mapping || !headers) return true;

    const geoIdx = headerIdx[mapping.geoCodeColumn];
    const geoLabelIdx = mapping.geoLabelColumn ? headerIdx[mapping.geoLabelColumn] : undefined;
    const yearIdx = headerIdx[mapping.yearColumn];
    const monthIdx = mapping.monthColumn ? headerIdx[mapping.monthColumn] : undefined;
    const monthLabelIdx = mapping.monthLabelColumn
      ? headerIdx[mapping.monthLabelColumn]
      : undefined;
    const unitIdx = mapping.unitColumn ? headerIdx[mapping.unitColumn] : undefined;
    const unitLabelIdx = mapping.unitLabelColumn ? headerIdx[mapping.unitLabelColumn] : undefined;
    const valIdx = headerIdx[mapping.measureColumn];
    const flagIdx = mapping.obsFlagColumn ? headerIdx[mapping.obsFlagColumn] : undefined;
    const flagLabelIdx = mapping.obsFlagLabelColumn
      ? headerIdx[mapping.obsFlagLabelColumn]
      : undefined;
    const confIdx = mapping.confStatusColumn ? headerIdx[mapping.confStatusColumn] : undefined;
    const confLabelIdx = mapping.confStatusLabelColumn
      ? headerIdx[mapping.confStatusLabelColumn]
      : undefined;
    const structIdIdx = headerIdx["STRUCTURE_ID"];
    const structNameIdx = headerIdx["STRUCTURE_NAME"];
    const keyIndices = mapping.keyColumns.map((k) => headerIdx[k]);
    const catMeta = mapping.categoryDimensions.map((dim) => ({
      key: dim.key,
      codeIdx: headerIdx[dim.codeColumn],
      labelIdx: dim.labelColumn ? headerIdx[dim.labelColumn] : undefined,
    }));

    for (let r = startRow; r < matrix.length; r++) {
      const cells = matrix[r] ?? [];
      if (cells.every((c) => c.trim() === "")) continue;
      totalSourceRows++;
      const lineNumber = totalSourceRows + 1;

      for (let c = 0; c < headers.length; c++) {
        const rawCell = (cells[c] ?? "").trim();
        if (rawCell === "") {
          colEmpty[c] = (colEmpty[c] ?? 0) + 1;
        } else {
          colNonEmpty[c] = (colNonEmpty[c] ?? 0) + 1;
          const set = colDistinct[c];
          if (set && set.size < 1000) set.add(rawCell);
          if (colAllNum[c]) {
            const nCheck = parseStrictNumber(rawCell);
            if (nCheck.kind !== "valid" || nCheck.value === null) {
              colAllNum[c] = false;
              colAllInt[c] = false;
            } else if (!Number.isInteger(nCheck.value)) {
              colAllInt[c] = false;
            }
          }
        }
      }

      if (!structureId && structIdIdx !== undefined && cells[structIdIdx]) {
        structureId = cells[structIdIdx]!.trim();
      }
      if (!detectedTitle && structNameIdx !== undefined && cells[structNameIdx]) {
        detectedTitle = cells[structNameIdx]!.trim();
      }

      const geoCode = intern((geoIdx !== undefined ? (cells[geoIdx] ?? "") : "").trim());
      const timeRaw = yearIdx !== undefined ? cells[yearIdx] : "";
      const monthRaw = monthIdx !== undefined ? cells[monthIdx] : undefined;

      if (!geoCode || !(timeRaw ?? "").trim()) {
        droppedInvalidRows++;
        pushIssue({
          rowIndex: lineNumber,
          field: !geoCode ? mapping.geoCodeColumn : mapping.yearColumn,
          severity: "error",
          code: "MISSING_REQUIRED",
          message: `Row ${lineNumber} missing required geographic or temporal field.`,
        });
        continue;
      }

      const parsedTime = parseTimeFields(timeRaw, monthRaw);
      if (!parsedTime.valid || parsedTime.year === null) {
        invalidTimeRows++;
        droppedInvalidRows++;
        pushIssue({
          rowIndex: lineNumber,
          field: mapping.yearColumn,
          severity: "error",
          code: "INVALID_TIME",
          message: parsedTime.error ?? `Row ${lineNumber} has invalid temporal value.`,
        });
        continue;
      }

      const parsedNum = parseStrictNumber(valIdx !== undefined ? cells[valIdx] : "");
      if (parsedNum.kind === "invalid") {
        invalidNumericRows++;
        droppedInvalidRows++;
        pushIssue({
          rowIndex: lineNumber,
          field: mapping.measureColumn,
          severity: "error",
          code: "INVALID_NUMBER",
          message: `Row ${lineNumber} has non-numeric ${mapping.measureColumn}: "${parsedNum.raw}".`,
        });
        continue;
      }

      const compositeKey = keyIndices
        .map((ki) => (ki !== undefined ? (cells[ki] ?? "").trim() : ""))
        .join("|");
      if (seenKeys.has(compositeKey)) {
        duplicateKeyRows++;
        pushIssue({
          rowIndex: lineNumber,
          field: mapping.keyColumns.join("+"),
          severity: "warning",
          code: "DUPLICATE_KEY",
          message: `Row ${lineNumber} duplicates composite key (${compositeKey}).`,
        });
      } else {
        seenKeys.add(compositeKey);
      }

      const sourceGeoLabel = intern(
        (geoLabelIdx !== undefined ? (cells[geoLabelIdx] ?? "") : "").trim() || geoCode
      );
      let gSum = geoSummaryMap.get(geoCode);
      if (!gSum) {
        gSum = { code: geoCode, sourceLabel: sourceGeoLabel, years: new Set(), rowCount: 0 };
        geoSummaryMap.set(geoCode, gSum);
      }
      gSum.rowCount++;
      gSum.years.add(parsedTime.year);

      const unitCode = intern(
        (unitIdx !== undefined ? (cells[unitIdx] ?? "").trim() : "") ||
          (mapping.defaultUnitCode ?? "NR")
      );
      const unitLabel = intern(
        (unitLabelIdx !== undefined ? (cells[unitLabelIdx] ?? "").trim() : "") ||
          getMeasureUnitMeta(unitCode).label
      );

      const obsFlagRaw = flagIdx !== undefined ? (cells[flagIdx] ?? "").trim() : "";
      const obsFlag = obsFlagRaw ? intern(obsFlagRaw) : null;
      const obsFlagLabel = obsFlag
        ? intern(
            (flagLabelIdx !== undefined ? (cells[flagLabelIdx] ?? "").trim() : "") ||
              EUROSTAT_OBS_FLAG_LABELS[obsFlag] ||
              obsFlag
          )
        : null;

      const confRaw = confIdx !== undefined ? (cells[confIdx] ?? "").trim() : "";
      const confStatus = confRaw ? intern(confRaw) : null;
      const confStatusLabel = confStatus
        ? intern(
            (confLabelIdx !== undefined ? (cells[confLabelIdx] ?? "").trim() : "") ||
              EUROSTAT_CONF_STATUS_LABELS[confStatus] ||
              confStatus
          )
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

      const categories: Record<string, string> = {};
      const categoryLabels: Record<string, string> = {};
      for (const cm of catMeta) {
        const code = intern(
          (cm.codeIdx !== undefined ? (cells[cm.codeIdx] ?? "").trim() : "") || "TOTAL"
        );
        const label = intern(
          (cm.labelIdx !== undefined ? (cells[cm.labelIdx] ?? "").trim() : "") ||
            (cm.key === "c_resid" ? EUROSTAT_RESIDENCE_LABELS[code] : undefined) ||
            code
        );
        categories[cm.key] = code;
        categoryLabels[cm.key] = label;
      }

      const monthCode = intern(parsedTime.monthCode);
      const monthLabel = intern(
        getMonthDisplayLabel(
          monthCode,
          monthLabelIdx !== undefined ? cells[monthLabelIdx] : undefined
        )
      );
      const periodKey = intern(parsedTime.periodKey);

      observations.push({
        id: `${lineNumber}:${geoCode}:${periodKey}:${unitCode}:${categories.c_resid ?? ""}`,
        rowIndex: lineNumber,
        geoCode,
        geoLabel: sourceGeoLabel,
        sourceGeoLabel,
        countryCode: null,
        countryName: null,
        nutsLevel: null,
        parentGeoCode: null,
        geoMatchStatus: "unmatched",
        geoVintageMatched: null,
        year: parsedTime.year,
        monthCode,
        monthNumber: parsedTime.monthNumber,
        monthLabel,
        periodKey,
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

    return true;
  }

  function finalize(): BrowserStreamResult | BrowserStreamError {
    if (schemaError) return schemaError;
    if (!headers || headers.length === 0 || !mapping) {
      return {
        ok: false,
        error: "The selected file is empty or has no header row.",
        missingRequiredColumns: [],
        notes: [],
      };
    }

    const geoSummaries: DatasetGeoObservationSummary[] = Array.from(geoSummaryMap.values()).map(
      (g) => ({
        code: g.code,
        sourceLabel: g.sourceLabel,
        years: Array.from(g.years),
        rowCount: g.rowCount,
      })
    );

    const geoValidation = validateDatasetGeography(geoSummaries, null, catalogs, {});
    for (const obs of observations) {
      const match = geoValidation.matchesByCode.get(obs.geoCode);
      if (match) {
        obs.geoLabel = match.displayName;
        obs.countryCode = match.countryCode;
        obs.countryName = match.countryNameEn;
        obs.nutsLevel = match.level;
        obs.parentGeoCode = match.parentCode;
        obs.geoMatchStatus = match.status;
        obs.geoVintageMatched = match.matchedVintage;
      }
    }

    const columnProfiles: ColumnProfile[] = headers.map((h, i) => {
      const nonEmpty = colNonEmpty[i] ?? 0;
      const empty = colEmpty[i] ?? 0;
      const distinctSet = colDistinct[i] ?? new Set<string>();
      const inferredType: ColumnProfile["inferredType"] =
        nonEmpty === 0
          ? "empty"
          : colAllInt[i]
            ? "integer"
            : colAllNum[i]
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

    const emptyColumns = columnProfiles.filter((c) => c.nonEmptyCount === 0).map((c) => c.name);
    const constantColumns = columnProfiles
      .filter((c) => c.nonEmptyCount > 0 && c.distinctCount === 1)
      .map((c) => ({ name: c.name, value: c.sampleValues[0] ?? "" }));

    const cleaningRules: CleaningRuleLog[] = [
      {
        id: "browser-stream",
        title: "Browser-local ingestion (zero server storage)",
        description:
          "Processed the file completely inside your browser; raw data never left your device or hit Vercel's 4.5 MB limit.",
        affectedRows: totalSourceRows,
      },
      {
        id: "null-preservation",
        title: "Preserve missing & confidential observations as null",
        description: "Empty observation cells remain null and are never coerced to 0.",
        affectedRows: missingValueRows,
      },
      {
        id: "nuts-catalog-match",
        title: "Match geo codes against official GISCO NUTS 2024 + NUTS 2021",
        description:
          "Joined stable geo codes to cached GISCO NUTS 2024 (primary) and NUTS 2021 (legacy fallback) catalogs.",
        affectedRows: observations.length,
      },
    ];

    const limitations: string[] = [
      "Processed locally in browser memory — nothing is saved to a server or database. Refreshing the tab clears this uploaded session.",
      "NUTS regions are statistical units and may not match everyday provinces or states.",
    ];
    if (geoValidation.summary.unmatchedCount > 0) {
      limitations.push(
        `${geoValidation.summary.unmatchedCount} distinct geographic code(s) did not match GISCO NUTS 2024 or 2021 and are preserved as unmatched.`
      );
    }

    const qualityReport: DataQualityReport = {
      datasetId: `local-${Date.now().toString(36)}`,
      datasetTitle: detectedTitle ?? fileName,
      sourceFileName: fileName,
      sourceFileSizeBytes: fileSizeBytes,
      isLosslessCompactSource: false,
      structureId,
      totalSourceRows,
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
      geoValidation: geoValidation.summary,
      cleaningRules,
      limitations,
    };

    const dimensions = buildDimensionCatalog(observations, mapping);

    return {
      ok: true,
      datasetId: qualityReport.datasetId,
      mapping,
      qualityReport,
      observations,
      dimensions,
      geographyCatalogs: buildCatalogMetadataSummary(catalogs),
      issuesSample,
    };
  }

  return {
    processRows,
    finalize,
    getRowCount: () => totalSourceRows,
  };
}

/**
 * Browser-local ingestion pipeline supporting `.csv`, `.tsv`, and `.xlsx` files.
 */
export async function runBrowserStreamPipeline(
  file: File,
  catalogs: LoadedNutsCatalogs,
  options: {
    customMapping?: DatasetColumnMapping;
    sheetName?: string;
    onProgress?: (info: { rowsParsed: number; percent: number }) => void;
  } = {}
): Promise<BrowserStreamResult | BrowserStreamError> {
  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith(".xls")) {
    return {
      ok: false,
      error: "Legacy binary .xls files are not supported directly.",
      missingRequiredColumns: [],
      notes: ["Please save/export your workbook as .xlsx, .csv, or .tsv and drop it again."],
    };
  }

  const processor = createMatrixProcessor(file.name, file.size, catalogs, options.customMapping);

  // Excel (.xlsx) path
  if (lowerName.endsWith(".xlsx")) {
    try {
      options.onProgress?.({ rowsParsed: 0, percent: 15 });
      const sheets = await readXlsxFile(file);
      const targetSheet = options.sheetName
        ? sheets.find((s) => s.sheet === options.sheetName)
        : sheets[0];

      if (!targetSheet || targetSheet.data.length === 0) {
        return {
          ok: false,
          error: "The selected Excel sheet is empty.",
          missingRequiredColumns: [],
          notes: [],
        };
      }

      const matrix: string[][] = targetSheet.data.map((row) => row.map(normalizeCellValue));
      processor.processRows(matrix);
      options.onProgress?.({ rowsParsed: processor.getRowCount(), percent: 100 });
      return processor.finalize();
    } catch (err) {
      return {
        ok: false,
        error: `Failed to parse Excel (.xlsx) file: ${err instanceof Error ? err.message : "Unknown error"}`,
        missingRequiredColumns: [],
        notes: [],
      };
    }
  }

  // CSV / TSV streaming path (1 MB chunks) with auto-unpivot for Eurostat Wide TSVs
  const isTsv = lowerName.endsWith(".tsv");
  return new Promise((resolve) => {
    let bytesDone = 0;
    let wideTsvSpec: EurostatWideTsvSpec | null = null;
    let wideProcessor: ReturnType<typeof createMatrixProcessor> | null = null;
    let sawFirstChunk = false;

    Papa.parse<string[]>(file, {
      header: false,
      delimiter: isTsv ? "\t" : "",
      skipEmptyLines: "greedy",
      chunkSize: 1024 * 1024,
      chunk: (results, parser) => {
        const rows = results.data;
        if (rows.length === 0) return;

        let isFirstWideChunk = false;
        if (!sawFirstChunk) {
          sawFirstChunk = true;
          isFirstWideChunk = true;
          wideTsvSpec = detectEurostatWideTsvHeader(rows[0] ?? []);
          if (wideTsvSpec) {
            wideProcessor = createMatrixProcessor(
              file.name,
              file.size,
              catalogs,
              options.customMapping ?? wideTsvSpec.mapping
            );
            wideProcessor.processRows([wideTsvSpec.syntheticHeaders]);
          }
        }

        if (wideTsvSpec && wideProcessor) {
          const startIdx = isFirstWideChunk ? 1 : 0;
          const melted: string[][] = [];
          for (let r = startIdx; r < rows.length; r++) {
            const cells = rows[r] ?? [];
            const dimValues = (cells[0] ?? "").split(",").map((s) => s.trim());
            if (dimValues.length < wideTsvSpec.dimNames.length) continue;
            const dimSliceVal =
              !wideTsvSpec.hasExplicitResid && wideTsvSpec.extraDimIndices.length > 0
                ? wideTsvSpec.extraDimIndices.map((i) => dimValues[i] ?? "").join(" · ")
                : null;
            for (let t = 0; t < wideTsvSpec.timeHeaders.length; t++) {
              const period = wideTsvSpec.timeHeaders[t];
              if (!period) continue;
              const parsedCell = parseEurostatTsvCell(cells[t + 1] ?? "");
              if (!parsedCell.value && !parsedCell.flag && !parsedCell.conf) continue;
              melted.push([
                ...dimValues.slice(0, wideTsvSpec.dimNames.length),
                ...(dimSliceVal !== null ? [dimSliceVal] : []),
                period,
                parsedCell.value,
                parsedCell.flag,
                parsedCell.conf,
              ]);
            }
          }
          if (melted.length > 0) {
            const ok = wideProcessor.processRows(melted);
            if (!ok) {
              parser.abort();
              return;
            }
          }
        } else {
          const ok = processor.processRows(rows);
          if (!ok) {
            parser.abort();
            return;
          }
        }

        const activeCount = wideProcessor ? wideProcessor.getRowCount() : processor.getRowCount();
        bytesDone = Math.min(file.size, bytesDone + 1024 * 1024);
        options.onProgress?.({
          rowsParsed: activeCount,
          percent: file.size > 0 ? Math.min(98, Math.round((bytesDone / file.size) * 100)) : 50,
        });
      },
      error: (err) => {
        resolve({
          ok: false,
          error: `Failed to read ${isTsv ? "TSV" : "CSV"} file: ${err.message}`,
          missingRequiredColumns: [],
          notes: [],
        });
      },
      complete: () => {
        const active = wideProcessor ?? processor;
        options.onProgress?.({ rowsParsed: active.getRowCount(), percent: 100 });
        resolve(active.finalize());
      },
    });
  });
}
