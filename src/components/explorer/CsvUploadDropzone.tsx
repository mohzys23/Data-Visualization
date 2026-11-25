"use client";

import { useMemo, useRef, useState } from "react";
import Papa from "papaparse";
import readXlsxFile from "read-excel-file/browser";
import {
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  FolderOpen,
  ShieldCheck,
  SlidersHorizontal,
  Table2,
  Upload,
  X,
} from "lucide-react";
import {
  buildLoadedNutsCatalogs,
  type LoadedNutsCatalogs,
} from "@/lib/geography/nutsMatcher";
import {
  detectEurostatWideTsvHeader,
  parseEurostatTsvCell,
  runBrowserStreamPipeline,
  type BrowserStreamResult,
  type EurostatWideTsvSpec,
} from "@/lib/pipeline/browserStreamPipeline";
import { SelectDropdown, type DropdownOption } from "@/components/ui/SelectDropdown";
import type { DatasetColumnMapping, NutsCatalogFile } from "@/lib/types/data";

interface CsvUploadDropzoneProps {
  onLocalDatasetLoaded: (dataset: BrowserStreamResult) => void;
  onFilePresenceChange?: (hasFile: boolean) => void;
}

let cachedBrowserCatalogs: LoadedNutsCatalogs | null = null;

async function getBrowserNutsCatalogs(): Promise<LoadedNutsCatalogs> {
  if (cachedBrowserCatalogs) return cachedBrowserCatalogs;
  const res = await fetch("/api/geography/catalogs");
  if (!res.ok) {
    throw new Error(`Failed to fetch GISCO NUTS catalogs (HTTP ${res.status}).`);
  }
  const json = (await res.json()) as {
    primary2024: NutsCatalogFile;
    fallback2021: NutsCatalogFile;
  };
  cachedBrowserCatalogs = buildLoadedNutsCatalogs(json.primary2024, json.fallback2021);
  return cachedBrowserCatalogs;
}

function guessColumn(headers: string[], candidates: string[]): string {
  const lower = new Map(headers.map((h) => [h.toLowerCase(), h]));
  for (const c of candidates) {
    const exact = lower.get(c.toLowerCase());
    if (exact) return exact;
  }
  for (const c of candidates) {
    const partial = headers.find((h) => h.toLowerCase().includes(c.toLowerCase()));
    if (partial) return partial;
  }
  return "";
}

/**
 * Drag-and-drop loader supporting CSV, TSV (including Eurostat Wide TSVs),
 * and Excel (.xlsx) with full-width 10-row sample preview & 4-column role mapping.
 */
export function CsvUploadDropzone({
  onLocalDatasetLoaded,
  onFilePresenceChange,
}: CsvUploadDropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<string>("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [sampleRow, setSampleRow] = useState<string[]>([]);
  const [previewRows, setPreviewRows] = useState<string[][]>([]);
  const [showSamplePreview, setShowSamplePreview] = useState(true);
  const [isEurostatAuto, setIsEurostatAuto] = useState(false);
  const [showCustomMapper, setShowCustomMapper] = useState(true);
  const [wideTsvSpec, setWideTsvSpec] = useState<EurostatWideTsvSpec | null>(null);

  const [geoCol, setGeoCol] = useState("");
  const [geoLabelCol, setGeoLabelCol] = useState("");
  const [yearCol, setYearCol] = useState("");
  const [monthCol, setMonthCol] = useState("");
  const [valueCol, setValueCol] = useState("");
  const [unitCol, setUnitCol] = useState("");
  const [categoryCol, setCategoryCol] = useState("");

  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<{ rowsParsed: number; percent: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const columnOptions: DropdownOption[] = useMemo(
    () =>
      headers.map((h, i) => {
        const sample = (sampleRow[i] ?? "").trim();
        return {
          value: h,
          label: h,
          description: sample ? `Sample: ${sample.slice(0, 48)}` : undefined,
        };
      }),
    [headers, sampleRow]
  );

  // Order preview columns so actively mapped roles appear first on the left (no horizontal hunt)
  const orderedPreviewCols = useMemo(() => {
    const priorityOrder = [
      geoCol,
      geoLabelCol,
      yearCol,
      monthCol,
      valueCol,
      unitCol,
      categoryCol,
    ].filter(Boolean);
    const seen = new Set<number>();
    const result: Array<{ name: string; origIdx: number }> = [];

    for (const colName of priorityOrder) {
      const idx = headers.indexOf(colName);
      if (idx !== -1 && !seen.has(idx)) {
        seen.add(idx);
        result.push({ name: headers[idx]!, origIdx: idx });
      }
    }
    headers.forEach((h, idx) => {
      if (!seen.has(idx)) {
        seen.add(idx);
        result.push({ name: h, origIdx: idx });
      }
    });
    return result;
  }, [headers, geoCol, geoLabelCol, yearCol, monthCol, valueCol, unitCol, categoryCol]);

  const clearFile = () => {
    setFile(null);
    setHeaders([]);
    setSampleRow([]);
    setPreviewRows([]);
    setSheetNames([]);
    setSelectedSheet("");
    setWideTsvSpec(null);
    setShowCustomMapper(true);
    setError(null);
    setProgress(null);
    onFilePresenceChange?.(false);
  };

  const applyDetectedMatrix = (rawHeaderRow: string[], rawDataRows: string[][]) => {
    const tsvWide = detectEurostatWideTsvHeader(rawHeaderRow);
    setWideTsvSpec(tsvWide);
    setShowCustomMapper(true);
    setShowSamplePreview(true);

    if (tsvWide) {
      // Sample up to 10 diverse rows (1 numeric observation per raw line first, newest period first)
      const numericMatches: string[][] = [];
      const fallbackMatches: string[][] = [];

      for (const rawRow of rawDataRows) {
        if (numericMatches.length >= 10) break;
        const dimValues = (rawRow[0] ?? "").split(",").map((s) => s.trim());
        if (dimValues.length < tsvWide.dimNames.length) continue;
        const dimSliceVal =
          !tsvWide.hasExplicitResid && tsvWide.extraDimIndices.length > 0
            ? tsvWide.extraDimIndices.map((i) => dimValues[i] ?? "").join(" · ")
            : null;

        let pickedNumeric = false;
        for (let t = tsvWide.timeHeaders.length - 1; t >= 0; t--) {
          const period = tsvWide.timeHeaders[t];
          if (!period) continue;
          const parsedCell = parseEurostatTsvCell(rawRow[t + 1] ?? "");
          if (parsedCell.value !== "") {
            numericMatches.push([
              ...tsvWide.dimNames.map((_, i) => dimValues[i] ?? ""),
              ...(dimSliceVal !== null ? [dimSliceVal] : []),
              period,
              parsedCell.value,
              parsedCell.flag,
              parsedCell.conf,
            ]);
            pickedNumeric = true;
            break;
          } else if (!pickedNumeric && fallbackMatches.length < 10 && (parsedCell.flag || parsedCell.conf)) {
            fallbackMatches.push([
              ...tsvWide.dimNames.map((_, i) => dimValues[i] ?? ""),
              ...(dimSliceVal !== null ? [dimSliceVal] : []),
              period,
              parsedCell.value,
              parsedCell.flag,
              parsedCell.conf,
            ]);
            break;
          }
        }
      }

      const meltedPreview =
        numericMatches.length >= 10
          ? numericMatches.slice(0, 10)
          : [...numericMatches, ...fallbackMatches].slice(0, 10);

      setHeaders(tsvWide.syntheticHeaders);
      setSampleRow(meltedPreview[0] ?? []);
      setPreviewRows(meltedPreview);
      setIsEurostatAuto(true);
      setGeoCol(tsvWide.mapping.geoCodeColumn);
      setGeoLabelCol(tsvWide.mapping.geoLabelColumn ?? "");
      setYearCol(tsvWide.mapping.yearColumn);
      setMonthCol(tsvWide.mapping.monthColumn ?? "");
      setValueCol(tsvWide.mapping.measureColumn);
      setUnitCol(tsvWide.mapping.unitColumn ?? "");
      setCategoryCol(tsvWide.mapping.categoryDimensions[0]?.codeColumn ?? "");
      return;
    }

    const cols = rawHeaderRow.map((h) => String(h).replace(/^\uFEFF/, "").trim()).filter(Boolean);
    const cleanedRows = rawDataRows
      .filter((r) => r.some((c) => c.trim() !== ""))
      .slice(0, 10)
      .map((r) => cols.map((_, idx) => (r[idx] ?? "").trim()));
    setHeaders(cols);
    setSampleRow(cleanedRows[0] ?? []);
    setPreviewRows(cleanedRows);

    const hasEurostatCore =
      cols.includes("geo") && cols.includes("TIME_PERIOD") && cols.includes("OBS_VALUE");
    setIsEurostatAuto(hasEurostatCore);

    setGeoCol(
      hasEurostatCore
        ? "geo"
        : guessColumn(cols, ["geo", "nuts", "region_code", "country_code", "region", "country"])
    );
    setGeoLabelCol(
      hasEurostatCore
        ? guessColumn(cols, ["Geopolitical entity (reporting)", "geo_label"])
        : guessColumn(cols, ["geo_label", "region_name", "country_name", "name", "label"])
    );
    setYearCol(
      hasEurostatCore
        ? "TIME_PERIOD"
        : guessColumn(cols, ["TIME_PERIOD", "period", "date", "year"])
    );
    setMonthCol(guessColumn(cols, ["month", "month_code"]));
    setValueCol(
      hasEurostatCore
        ? "OBS_VALUE"
        : guessColumn(cols, ["OBS_VALUE", "value", "nights", "count", "amount", "metric"])
    );
    setUnitCol(
      hasEurostatCore
        ? guessColumn(cols, ["unit"])
        : guessColumn(cols, ["unit", "unit_code", "measure"])
    );
    setCategoryCol(
      hasEurostatCore
        ? guessColumn(cols, ["c_resid"])
        : guessColumn(cols, ["c_resid", "category", "residence", "type", "group"])
    );
  };

  const inspectFile = async (picked: File) => {
    setError(null);
    setProgress(null);
    setSheetNames([]);
    setSelectedSheet("");
    setWideTsvSpec(null);
    const lower = picked.name.toLowerCase();

    if (lower.endsWith(".xls")) {
      setError("Legacy .xls binary format is not supported. Please save as .xlsx, .csv, or .tsv.");
      return;
    }
    if (!lower.endsWith(".csv") && !lower.endsWith(".tsv") && !lower.endsWith(".xlsx")) {
      setError("Please select a .csv, .tsv, or .xlsx (Excel) file.");
      return;
    }
    if (picked.size === 0) {
      setError("The selected file is empty.");
      return;
    }

    try {
      if (lower.endsWith(".xlsx")) {
        const sheets = await readXlsxFile(picked);
        if (sheets.length === 0 || !sheets[0]) {
          setError("No sheets found in this Excel workbook.");
          return;
        }
        const names = sheets.map((s) => s.sheet);
        setSheetNames(names);
        setSelectedSheet(names[0] ?? "");
        const firstHeaderRow = (sheets[0].data[0] ?? []).map((h) => String(h ?? ""));
        const sampleRows = sheets[0].data
          .slice(1, 50)
          .map((row) => (row ?? []).map((v) => String(v ?? "")));
        if (firstHeaderRow.filter((s) => s.trim()).length < 3) {
          setError("Could not detect at least 3 columns in row 1 of the first Excel sheet.");
          return;
        }
        setFile(picked);
        onFilePresenceChange?.(true);
        applyDetectedMatrix(firstHeaderRow, sampleRows);
        return;
      }

      const isTsv = lower.endsWith(".tsv");
      const headSlice = await picked.slice(0, 131072).text();
      const preview = Papa.parse<string[]>(headSlice.replace(/^\uFEFF/, ""), {
        header: false,
        delimiter: isTsv ? "\t" : "",
        preview: 120,
      });
      const row0 = preview.data[0] ?? [];
      const dataRows = preview.data.slice(1);
      if (row0.filter((s) => String(s).trim()).length < 2) {
        setError("Could not detect valid columns in the header row.");
        return;
      }

      setFile(picked);
      onFilePresenceChange?.(true);
      applyDetectedMatrix(
        row0.map((h) => String(h)),
        dataRows.map((r) => (r ?? []).map((v) => String(v ?? "")))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read file header.");
    }
  };

  const handleSheetChange = async (sheetName: string) => {
    setSelectedSheet(sheetName);
    if (!file) return;
    const sheets = await readXlsxFile(file);
    const hit = sheets.find((s) => s.sheet === sheetName);
    const r0 = (hit?.data[0] ?? []).map((h) => String(h ?? ""));
    const rData = (hit?.data ?? [])
      .slice(1, 50)
      .map((row) => (row ?? []).map((v) => String(v ?? "")));
    applyDetectedMatrix(r0, rData);
  };

  const handleLoadLocally = async () => {
    if (!file) return;
    setProcessing(true);
    setError(null);
    setProgress({ rowsParsed: 0, percent: 2 });

    try {
      let customMapping: DatasetColumnMapping | undefined;
      const matchesWideAuto =
        Boolean(wideTsvSpec) &&
        geoCol === wideTsvSpec?.mapping.geoCodeColumn &&
        yearCol === wideTsvSpec?.mapping.yearColumn &&
        valueCol === wideTsvSpec?.mapping.measureColumn &&
        unitCol === (wideTsvSpec?.mapping.unitColumn ?? "") &&
        categoryCol === (wideTsvSpec?.mapping.categoryDimensions[0]?.codeColumn ?? "") &&
        monthCol === "" &&
        geoLabelCol === "";

      const matchesEurostatCsvAuto =
        isEurostatAuto &&
        !wideTsvSpec &&
        geoCol === "geo" &&
        yearCol === "TIME_PERIOD" &&
        valueCol === "OBS_VALUE" &&
        unitCol === guessColumn(headers, ["unit"]) &&
        categoryCol === guessColumn(headers, ["c_resid"]) &&
        monthCol === guessColumn(headers, ["month", "month_code"]) &&
        geoLabelCol === guessColumn(headers, ["Geopolitical entity (reporting)", "geo_label"]);

      if (!matchesWideAuto && !matchesEurostatCsvAuto) {
        if (!geoCol || !yearCol || !valueCol) {
          setError("Please map Geography, Time/Year, and Numeric Value columns before loading.");
          setProcessing(false);
          setProgress(null);
          return;
        }
        customMapping = {
          id: `custom-${Date.now().toString(36)}`,
          name: `Custom Dataset (${file.name})`,
          description: "User-defined column role mapping.",
          geoCodeColumn: geoCol,
          geoLabelColumn: geoLabelCol || undefined,
          yearColumn: yearCol,
          monthColumn: monthCol || undefined,
          unitColumn: unitCol || undefined,
          defaultUnitCode: unitCol ? undefined : "NR",
          measureColumn: valueCol,
          obsFlagColumn: headers.includes("OBS_FLAG") ? "OBS_FLAG" : undefined,
          confStatusColumn: headers.includes("CONF_STATUS") ? "CONF_STATUS" : undefined,
          categoryDimensions: categoryCol
            ? [
                {
                  key: "c_resid",
                  codeColumn: categoryCol,
                  displayName:
                    categoryCol === "__dim_slice" && wideTsvSpec
                      ? wideTsvSpec.mapping.categoryDimensions[0]?.displayName ?? categoryCol
                      : categoryCol,
                },
              ]
            : [],
          keyColumns: wideTsvSpec
            ? [...wideTsvSpec.dimNames, "TIME_PERIOD"]
            : [
                geoCol,
                yearCol,
                ...(monthCol ? [monthCol] : []),
                ...(unitCol ? [unitCol] : []),
                ...(categoryCol ? [categoryCol] : []),
              ],
        };
      }

      const catalogs = await getBrowserNutsCatalogs();
      const result = await runBrowserStreamPipeline(file, catalogs, {
        customMapping,
        sheetName: selectedSheet || undefined,
        onProgress: (p) => setProgress(p),
      });

      if (!result.ok) {
        const extra = result.notes.length > 0 ? ` ${result.notes.join(" ")}` : "";
        throw new Error(`${result.error}${extra}`);
      }

      onLocalDatasetLoaded(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to process file locally.");
    } finally {
      setProcessing(false);
    }
  };

  const hiddenInput = (
    <input
      ref={inputRef}
      type="file"
      accept=".csv,.tsv,.xlsx,text/csv,text/tab-separated-values,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      className="hidden"
      onChange={(e) => {
        const picked = e.target.files?.[0];
        if (picked) void inspectFile(picked);
        e.target.value = "";
      }}
    />
  );

  // Empty state: compact dropzone card side-by-side with Provided Eurostat Dataset
  if (!file) {
    return (
      <div className="flex h-full flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">
              Upload CSV, TSV, or Excel (.xlsx)
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
              <ShieldCheck className="h-3 w-3" />
              100% browser-local
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Processes right in your browser — nothing is uploaded or saved to Vercel.
          </p>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (processing) return;
              const dropped = e.dataTransfer.files?.[0];
              if (dropped) void inspectFile(dropped);
            }}
            onClick={() => !processing && inputRef.current?.click()}
            className={`mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-5 py-10 text-center transition ${
              dragging
                ? "border-blue-600 bg-blue-50"
                : "border-slate-300 bg-slate-50/70 hover:border-blue-500 hover:bg-blue-50/30"
            }`}
          >
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-blue-700 text-white shadow-xs">
              <Upload className="h-5 w-5" />
            </span>
            <p className="mt-3 text-sm font-semibold text-slate-900">
              Drop CSV, TSV, or Excel (.xlsx) here, or click to browse
            </p>
            <p className="mt-1 max-w-sm text-xs text-slate-500">
              Supports standard datasets, Excel sheets, and Eurostat Wide TSVs with automatic
              10-row preview &amp; column mapping.
            </p>
            {hiddenInput}
          </div>

          {error && (
            <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </p>
          )}
        </div>

        <div className="mt-5 flex items-center justify-between text-[11px] text-slate-400">
          <span>CSV · TSV · Excel (.xlsx)</span>
          <span>1 MB streaming chunks · Zero server storage</span>
        </div>
      </div>
    );
  }

  // Active file workspace: full-width compact header + mapping + 10-row sample preview
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (processing) return;
        const dropped = e.dataTransfer.files?.[0];
        if (dropped) void inspectFile(dropped);
      }}
      className={`rounded-2xl border bg-white p-5 shadow-xs transition ${
        dragging ? "border-blue-600 ring-2 ring-blue-100" : "border-slate-200"
      }`}
    >
      {hiddenInput}

      {/* Top Action & File Identity Bar (Analyze File always visible above the fold) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
            <FileSpreadsheet className="h-5 w-5" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900">{file.name}</h3>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600">
                {(file.size / (1024 * 1024)).toFixed(2)} MB
              </span>
              {wideTsvSpec ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" />
                  Eurostat Wide TSV · {wideTsvSpec.dimNames.length} dims ×{" "}
                  {wideTsvSpec.timeHeaders.length} periods
                </span>
              ) : isEurostatAuto ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" />
                  Eurostat CSV auto-detected
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-medium text-blue-700">
                  Custom column mapping
                </span>
              )}
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                <ShieldCheck className="h-3 w-3 text-emerald-600" />
                Browser-local
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {headers.length} columns ready ·{" "}
              {wideTsvSpec
                ? `Unpivoting ${wideTsvSpec.dimNames.join(", ")} across ${wideTsvSpec.timeHeaders[0]}–${wideTsvSpec.timeHeaders[wideTsvSpec.timeHeaders.length - 1]}`
                : "Verify or customize your column roles below before launching the explorer."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={processing}
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Change file
          </button>
          <button
            type="button"
            disabled={processing}
            onClick={clearFile}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-500 hover:text-red-600 disabled:opacity-40"
          >
            <X className="h-3.5 w-3.5" />
            Clear
          </button>
          <button
            type="button"
            disabled={processing}
            onClick={() => void handleLoadLocally()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <span>{processing ? "Processing…" : "Analyze File"}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {processing && progress && (
        <div className="mt-4 space-y-1.5 rounded-xl border border-blue-100 bg-blue-50/50 p-3">
          <div className="flex items-center justify-between text-xs text-slate-700">
            <span>Processing &amp; validating rows locally…</span>
            <span className="font-mono tabular-nums">
              {progress.rowsParsed.toLocaleString("en-US")} rows ({progress.percent}%)
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-blue-100">
            <div
              className="h-full bg-blue-600 transition-all duration-150"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-4 rounded-xl bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
          {error}
        </p>
      )}

      {/* Excel Sheet selector if multi-sheet */}
      {sheetNames.length > 1 && (
        <div className="mt-4 max-w-xs">
          <SelectDropdown
            label="Excel Sheet"
            value={selectedSheet}
            options={sheetNames.map((s) => ({ value: s, label: s }))}
            onChange={(s) => void handleSheetChange(s)}
          />
        </div>
      )}

      {/* Column Mapping Section (4-column wide layout, always visible by default) */}
      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/80 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <SlidersHorizontal className="h-4 w-4 text-blue-600" />
            <span className="font-semibold text-slate-800">Column Mapping</span>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
              {geoCol && (
                <span className="rounded-md bg-blue-100 px-2 py-0.5 font-medium text-blue-800">
                  Geo: <code className="font-mono">{geoCol}</code>
                </span>
              )}
              {yearCol && (
                <span className="rounded-md bg-indigo-100 px-2 py-0.5 font-medium text-indigo-800">
                  Time: <code className="font-mono">{yearCol}</code>
                </span>
              )}
              {valueCol && (
                <span className="rounded-md bg-emerald-100 px-2 py-0.5 font-medium text-emerald-800">
                  Value: <code className="font-mono">{valueCol}</code>
                </span>
              )}
              {unitCol && (
                <span className="rounded-md bg-amber-100 px-2 py-0.5 font-medium text-amber-800">
                  Unit: <code className="font-mono">{unitCol}</code>
                </span>
              )}
              {categoryCol && (
                <span className="rounded-md bg-purple-100 px-2 py-0.5 font-medium text-purple-800">
                  Category: <code className="font-mono">{categoryCol}</code>
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowCustomMapper((v) => !v)}
            className="text-[11px] font-medium text-blue-700 hover:underline"
          >
            {showCustomMapper ? "Collapse mapping" : "Edit column mapping"}
          </button>
        </div>

        {showCustomMapper && (
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <SelectDropdown
              label="Geography code *"
              value={geoCol}
              options={columnOptions}
              onChange={setGeoCol}
              allowEmpty
              emptyLabel="— Select column —"
              placeholder="Choose geography column…"
            />
            <SelectDropdown
              label="Time / Year (YYYY or YYYY-MM) *"
              value={yearCol}
              options={columnOptions}
              onChange={setYearCol}
              allowEmpty
              emptyLabel="— Select column —"
              placeholder="Choose time column…"
            />
            <SelectDropdown
              label="Numeric value *"
              value={valueCol}
              options={columnOptions}
              onChange={setValueCol}
              allowEmpty
              emptyLabel="— Select column —"
              placeholder="Choose value column…"
            />
            <SelectDropdown
              label="Unit / Metric (optional)"
              value={unitCol}
              options={columnOptions}
              onChange={setUnitCol}
              allowEmpty
              emptyLabel="None"
            />
            <SelectDropdown
              label="Category (optional)"
              value={categoryCol}
              options={columnOptions}
              onChange={setCategoryCol}
              allowEmpty
              emptyLabel="None"
            />
            <SelectDropdown
              label="Month column (optional)"
              value={monthCol}
              options={columnOptions}
              onChange={setMonthCol}
              allowEmpty
              emptyLabel="None"
            />
            <SelectDropdown
              label="Place label (optional)"
              value={geoLabelCol}
              options={columnOptions}
              onChange={setGeoLabelCol}
              allowEmpty
              emptyLabel="None"
            />
          </div>
        )}
      </div>

      {/* Full-Width 10-Row Sample Preview Table (mapped columns ordered first) */}
      {previewRows.length > 0 && (
        <div className="mt-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800">
              <Table2 className="h-4 w-4 text-slate-500" />
              <span>
                Sample data preview ({previewRows.length}{" "}
                {previewRows.length === 1 ? "row" : "rows"} · {headers.length} columns · mapped
                columns shown first)
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowSamplePreview((v) => !v)}
              className="text-[11px] font-medium text-blue-700 hover:underline"
            >
              {showSamplePreview ? "Hide preview" : "Show sample rows"}
            </button>
          </div>

          {showSamplePreview && (
            <div className="max-h-72 overflow-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700">
                  <tr>
                    <th className="border-b border-r border-slate-200 px-2.5 py-2 font-mono text-[10px] font-semibold text-slate-400">
                      #
                    </th>
                    {orderedPreviewCols.map(({ name: h }) => {
                      const roles: Array<{ label: string; cls: string }> = [];
                      if (h === geoCol) roles.push({ label: "Geo", cls: "bg-blue-100 text-blue-800" });
                      if (h === geoLabelCol) {
                        roles.push({ label: "Label", cls: "bg-sky-100 text-sky-800" });
                      }
                      if (h === yearCol) {
                        roles.push({ label: "Time", cls: "bg-indigo-100 text-indigo-800" });
                      }
                      if (h === monthCol) {
                        roles.push({ label: "Month", cls: "bg-violet-100 text-violet-800" });
                      }
                      if (h === valueCol) {
                        roles.push({ label: "Value", cls: "bg-emerald-100 text-emerald-800" });
                      }
                      if (h === unitCol) roles.push({ label: "Unit", cls: "bg-amber-100 text-amber-800" });
                      if (h === categoryCol) {
                        roles.push({ label: "Category", cls: "bg-purple-100 text-purple-800" });
                      }
                      return (
                        <th
                          key={h}
                          className={`whitespace-nowrap border-b border-r border-slate-200 px-3 py-2 font-semibold last:border-r-0 ${
                            roles.length > 0 ? "bg-blue-50/80" : ""
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[11px] text-slate-900">{h}</span>
                            {roles.map((r) => (
                              <span
                                key={r.label}
                                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${r.cls}`}
                              >
                                {r.label}
                              </span>
                            ))}
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {previewRows.map((row, rowIdx) => (
                    <tr key={rowIdx} className="hover:bg-slate-50/80">
                      <td className="border-r border-slate-100 px-2.5 py-1.5 font-mono text-[10px] text-slate-400">
                        {rowIdx + 1}
                      </td>
                      {orderedPreviewCols.map(({ name: h, origIdx }) => {
                        const cellVal = row[origIdx] ?? "";
                        const isMapped =
                          h === geoCol ||
                          h === geoLabelCol ||
                          h === yearCol ||
                          h === monthCol ||
                          h === valueCol ||
                          h === unitCol ||
                          h === categoryCol;
                        return (
                          <td
                            key={`${rowIdx}-${h}`}
                            title={cellVal}
                            className={`max-w-[200px] truncate whitespace-nowrap border-r border-slate-100 px-3 py-1.5 font-mono text-[11px] last:border-r-0 ${
                              isMapped ? "bg-blue-50/20 text-slate-900" : "text-slate-600"
                            }`}
                          >
                            {cellVal !== "" ? cellVal : <span className="text-slate-300">—</span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
