"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Database,
  FileSpreadsheet,
  Globe2,
  Info,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import type { DataQualityReport, DatasetColumnMapping } from "@/lib/types/data";

interface DataQualityPanelProps {
  qualityReport: DataQualityReport;
  mapping: DatasetColumnMapping;
  geographyCatalogs: {
    primary: { vintage: string; authority: string; entryCount: number; fetchedAt: string };
    fallback: { vintage: string; authority: string; entryCount: number; fetchedAt: string };
  };
  deploymentLimits: {
    maxServerUploadBytes: number;
    vercelRequestBodyLimitMb: number;
    note: string;
  };
  onSwitchDataset: () => void;
}

export function DataQualityPanel({
  qualityReport,
  mapping,
  geographyCatalogs,
  deploymentLimits,
  onSwitchDataset,
}: DataQualityPanelProps) {
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);

  const gv = qualityReport.geoValidation;
  const confC = qualityReport.confRowsByCode["C"]?.count ?? 0;
  const flagE = qualityReport.flaggedRowsByCode["e"]?.count ?? 0;
  const flagU = qualityReport.flaggedRowsByCode["u"]?.count ?? 0;
  const totalQualityWarnings = flagE + flagU;
  const observedRows = qualityReport.validCanonicalRows - qualityReport.missingValueRows;
  const missingPct =
    qualityReport.totalSourceRows > 0
      ? ((qualityReport.missingValueRows / qualityReport.totalSourceRows) * 100).toFixed(1)
      : "0.0";
  const observedPct =
    qualityReport.totalSourceRows > 0
      ? ((observedRows / qualityReport.totalSourceRows) * 100).toFixed(1)
      : "0.0";

  const isHealthy = gv.unmatchedCount === 0 && qualityReport.droppedInvalidRows === 0;

  return (
    <div className="space-y-6">
      {/* 1. High-Level Dataset & Usability Status Banner */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                <Database className="h-4 w-4" />
              </span>
              <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                Data Quality &amp; Usability Summary
              </h2>
              {isHealthy ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 border border-emerald-200">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Verified &amp; Ready to Explore
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 border border-amber-200">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Usable with Caveats
                </span>
              )}
            </div>

            <p className="text-sm text-slate-600">
              Active file: <strong className="font-semibold text-slate-900">{qualityReport.sourceFileName}</strong>
              {qualityReport.structureId ? ` (${qualityReport.structureId})` : ""} ·{" "}
              <span className="font-medium text-slate-700">
                {qualityReport.totalSourceRows.toLocaleString("en-US")} total records
              </span>{" "}
              ({(qualityReport.sourceFileSizeBytes / (1024 * 1024)).toFixed(2)} MB)
            </p>

            <p className="text-xs text-slate-500">
              Processed entirely inside your browser memory — no data is stored or uploaded to external servers.
            </p>
          </div>

          <button
            type="button"
            onClick={onSwitchDataset}
            className="inline-flex touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 hover:text-slate-900 sm:self-start"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Switch Dataset / Upload New File
          </button>
        </div>
      </section>

      {/* 2. Key Statistical Distinctions: Missing vs True Zero vs Flags */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-blue-700" />
          <h3 className="text-sm font-bold text-slate-900">
            3 Core Rules for Interpreting This Data
          </h3>
        </div>
        <p className="text-xs text-slate-600">
          European regional statistics have subtle distinctions that directly impact charts and conclusions.
          The explorer handles them strictly according to official statistical standards:
        </p>

        <div className="grid gap-3.5 sm:grid-cols-3">
          {/* Rule 1: Missing Data */}
          <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-rose-800">
                1. Missing Data
              </span>
              <span className="rounded bg-rose-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-rose-800">
                Never Plotted as 0
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-700">
              When a region or month has no recorded data (or is withheld for confidentiality), it is kept as{" "}
              <strong className="text-slate-900">empty / null</strong>. The explorer breaks line charts cleanly
              over gaps instead of artificially dropping to zero.
            </p>
            <div className="mt-3 border-t border-rose-200/60 pt-2 text-[11px] text-rose-900 font-medium">
              Affects {qualityReport.missingValueRows.toLocaleString("en-US")} observations ({missingPct}% of dataset)
            </div>
          </div>

          {/* Rule 2: True Zeros */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-800">
                2. True Recorded Zeros
              </span>
              <span className="rounded bg-slate-200 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-800">
                Observed = 0
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-700">
              A value of zero means the reporting authority explicitly verified that the activity was measured
              and equaled zero (e.g. 0 tourist nights). These are highlighted with distinct diamond markers.
            </p>
            <div className="mt-3 border-t border-slate-200 pt-2 text-[11px] text-slate-700 font-medium">
              {qualityReport.trueZeroRows.toLocaleString("en-US")} true zero observations recorded
            </div>
          </div>

          {/* Rule 3: Quality Warnings & Flags */}
          <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-900">
                3. Quality Warnings
              </span>
              <span className="rounded bg-amber-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-900">
                Estimated / Provisional
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-700">
              Eurostat attaches quality flags to certain rows: <strong className="text-slate-900">e</strong> indicates
              estimated or provisional figures, while <strong className="text-slate-900">u</strong> indicates low reliability.
              They are rendered with circular warning halos on charts.
            </p>
            <div className="mt-3 border-t border-amber-200/60 pt-2 text-[11px] text-amber-900 font-medium">
              {totalQualityWarnings.toLocaleString("en-US")} flagged entries ({flagE.toLocaleString("en-US")} est. · {flagU.toLocaleString("en-US")} low rel.)
            </div>
          </div>
        </div>
      </section>

      {/* 3. At-a-Glance Usability Metrics Grid */}
      <section className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Dataset Health at a Glance
        </h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="text-[11px] font-medium text-slate-500">Usable Reported Data</div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900">
              {observedRows.toLocaleString("en-US")}
            </div>
            <div className="mt-0.5 text-[11px] text-emerald-700 font-medium">
              {observedPct}% of total rows
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="text-[11px] font-medium text-slate-500">Missing / Unreported</div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900">
              {qualityReport.missingValueRows.toLocaleString("en-US")}
            </div>
            <div className="mt-0.5 text-[11px] text-rose-700 font-medium">
              {missingPct}% — kept as null
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="text-[11px] font-medium text-slate-500">True Zeros (0)</div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900">
              {qualityReport.trueZeroRows.toLocaleString("en-US")}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">Explicit zero counts</div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="text-[11px] font-medium text-slate-500">Quality Warnings (e/u)</div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900">
              {totalQualityWarnings.toLocaleString("en-US")}
            </div>
            <div className="mt-0.5 text-[11px] text-amber-700">Estimated or provisional</div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="text-[11px] font-medium text-slate-500">Confidential (C)</div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900">
              {confC.toLocaleString("en-US")}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">Withheld by Eurostat</div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="text-[11px] font-medium text-slate-500">Distinct Places</div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900">
              {gv.totalDistinctGeoCodes}
            </div>
            <div className="mt-0.5 text-[11px] text-blue-700 font-medium">
              {gv.matchedPrimary2024Count + gv.matchedFallback2021Count} matched to maps
            </div>
          </div>
        </div>
      </section>

      {/* 4. Geographic Coverage & Boundary Versions in Plain Language */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Globe2 className="h-4 w-4 text-blue-700" />
          <h3 className="text-sm font-bold text-slate-900 sm:text-base">
            European Regional Coverage &amp; Map Alignment
          </h3>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed sm:text-sm">
          <strong>NUTS</strong> stands for <strong className="text-slate-900">Nomenclature of Territorial Units for Statistics</strong>—the
          European Union&apos;s standard system for dividing countries into comparable units:
          {" "}<strong>Level 0</strong> (Countries), <strong>Level 1</strong> (Major regions), <strong>Level 2</strong> (Basic regions / provinces), and <strong>Level 3</strong> (Small districts, starting in 2024 for 19 countries).
          Because regional boundaries are officially updated every three years, the explorer checks all region codes against European GISCO boundary maps.
        </p>

        {/* Geographic Summary Cards */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
            <div className="text-xs font-semibold text-emerald-900">Current NUTS 2024 Maps</div>
            <div className="mt-1 font-mono text-xl font-bold text-emerald-950">
              {gv.matchedPrimary2024Count}
            </div>
            <p className="mt-1 text-[11px] text-emerald-800">
              Region codes matching the latest official European standard.
            </p>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5">
            <div className="text-xs font-semibold text-amber-900">Older 2021 Region Borders</div>
            <div className="mt-1 font-mono text-xl font-bold text-amber-950">
              {gv.matchedFallback2021Count}
            </div>
            <p className="mt-1 text-[11px] text-amber-800">
              Historical boundary codes (pre-2024 update, e.g. redrawn Dutch/Portuguese regions) preserved so past data is not lost.
            </p>
          </div>

          <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5">
            <div className="text-xs font-semibold text-blue-900">Country &amp; Macro Aggregates</div>
            <div className="mt-1 font-mono text-xl font-bold text-blue-950">
              {gv.supranationalAggregateCount}
            </div>
            <p className="mt-1 text-[11px] text-blue-800">
              National totals and European aggregates (e.g. EU27, Euro Area).
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="text-xs font-semibold text-slate-800">Unmatched Region Codes</div>
            <div className={`mt-1 font-mono text-xl font-bold ${gv.unmatchedCount > 0 ? "text-red-700" : "text-emerald-700"}`}>
              {gv.unmatchedCount}
            </div>
            <p className="mt-1 text-[11px] text-slate-600">
              {gv.unmatchedCount === 0 ? "All geographic codes successfully matched." : "Codes not recognized in GISCO catalogs."}
            </p>
          </div>
        </div>

        {/* Overlap & Boundary Revision Warnings */}
        {gv.overlapWarnings.length > 0 && (
          <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
              <span>Boundary Revision Notice</span>
            </div>
            {gv.overlapWarnings.map((w) => (
              <p key={`${w.countryCode}-${w.year}`} className="text-xs text-amber-950 leading-relaxed">
                {w.message}
              </p>
            ))}
          </div>
        )}
      </section>

      {/* 5. Limitations & Analytical Considerations */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 space-y-3">
        <div className="flex items-center gap-2">
          <Info className="h-4 w-4 text-blue-700" />
          <h3 className="text-sm font-bold text-slate-900 sm:text-base">
            Important Considerations Before Drawing Conclusions
          </h3>
        </div>
        <p className="text-xs text-slate-600">
          Keep these statistical conventions in mind when analyzing or citing figures from this explorer:
        </p>

        <ul className="grid gap-2.5 sm:grid-cols-2 text-xs text-slate-700">
          {qualityReport.limitations.map((lim, i) => (
            <li
              key={i}
              className="flex items-start gap-2 rounded-xl border border-slate-100 bg-slate-50/80 p-3"
            >
              <span className="mt-0.5 inline-block h-2 w-2 shrink-0 rounded-full bg-blue-600" />
              <span>{lim}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* 6. Collapsible Technical Details & Data Pipeline Audit */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <button
          type="button"
          onClick={() => setShowTechnicalDetails((v) => !v)}
          className="flex w-full touch-manipulation items-center justify-between p-5 text-left transition hover:bg-slate-50 sm:p-6"
          aria-expanded={showTechnicalDetails}
        >
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="h-4 w-4 text-slate-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Technical Details, Schema Mapping &amp; Pipeline Audit Logs
              </h3>
              <p className="text-xs text-slate-500">
                Detailed column mappings, raw cleaning rules, GISCO catalog vintages, and low-level diagnostic logs.
              </p>
            </div>
          </div>
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600 transition group-hover:bg-slate-200">
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-200 ${
                showTechnicalDetails ? "rotate-180" : ""
              }`}
            />
          </span>
        </button>

        {showTechnicalDetails && (
          <div className="border-t border-slate-100 p-5 sm:p-6 space-y-6">
            {/* Column Schema Mapping */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Active Schema Adapter Mapping
              </h4>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
                <div className="grid gap-2 sm:grid-cols-3">
                  <div>
                    <span className="font-semibold text-slate-900">Adapter Name:</span>{" "}
                    <span className="text-slate-700">{mapping.name}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-900">Geo Code Column:</span>{" "}
                    <code className="rounded bg-white px-1.5 py-0.5 border border-slate-200">{mapping.geoCodeColumn}</code>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-900">Time Columns:</span>{" "}
                    <code className="rounded bg-white px-1.5 py-0.5 border border-slate-200">
                      {mapping.yearColumn}
                      {mapping.monthColumn ? ` + ${mapping.monthColumn}` : ""}
                    </code>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-900">Measure Column:</span>{" "}
                    <code className="rounded bg-white px-1.5 py-0.5 border border-slate-200">{mapping.measureColumn}</code>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-900">Quality Flags Column:</span>{" "}
                    <code className="rounded bg-white px-1.5 py-0.5 border border-slate-200">
                      {mapping.obsFlagColumn ?? "None"}
                    </code>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-900">Confidentiality Column:</span>{" "}
                    <code className="rounded bg-white px-1.5 py-0.5 border border-slate-200">
                      {mapping.confStatusColumn ?? "None"}
                    </code>
                  </div>
                </div>
              </div>
            </div>

            {/* GISCO Catalogs Reference */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Official GISCO Boundary Catalogs Used
              </h4>
              <div className="grid gap-3 sm:grid-cols-2 text-xs">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="font-bold text-slate-900">
                    Primary: {geographyCatalogs.primary.vintage} ({geographyCatalogs.primary.authority})
                  </div>
                  <p className="mt-1 text-slate-600">
                    {geographyCatalogs.primary.entryCount.toLocaleString("en-US")} official region definitions bundled.
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="font-bold text-slate-900">
                    Fallback: {geographyCatalogs.fallback.vintage} ({geographyCatalogs.fallback.authority})
                  </div>
                  <p className="mt-1 text-slate-600">
                    {geographyCatalogs.fallback.entryCount.toLocaleString("en-US")} legacy definitions preserved for multi-year continuity.
                  </p>
                </div>
              </div>
            </div>

            {/* Diagnostic Codes Breakdown (Legacy, Supranational, Unmatched) */}
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <h5 className="text-xs font-bold text-slate-800">
                  Legacy 2021 Codes ({gv.legacyCodes.length})
                </h5>
                <ul className="max-h-40 overflow-y-auto space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px] text-slate-600">
                  {gv.legacyCodes.length === 0 ? (
                    <li className="text-slate-400">None in active dataset</li>
                  ) : (
                    gv.legacyCodes.map((c) => (
                      <li key={c.code}>
                        <span className="font-mono font-bold text-amber-800">{c.code}</span> —{" "}
                        {c.sourceLabel} ({c.years.join(", ")})
                      </li>
                    ))
                  )}
                </ul>
              </div>

              <div className="space-y-1.5">
                <h5 className="text-xs font-bold text-slate-800">
                  Supranational Aggregates ({gv.supranationalCodes.length})
                </h5>
                <ul className="max-h-40 overflow-y-auto space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px] text-slate-600">
                  {gv.supranationalCodes.length === 0 ? (
                    <li className="text-slate-400">None in active dataset</li>
                  ) : (
                    gv.supranationalCodes.map((c) => (
                      <li key={c.code}>
                        <span className="font-mono font-bold text-blue-800">{c.code}</span> —{" "}
                        {c.sourceLabel}
                      </li>
                    ))
                  )}
                </ul>
              </div>

              <div className="space-y-1.5">
                <h5 className="text-xs font-bold text-slate-800">
                  Unmatched Codes ({gv.unmatchedCodes.length})
                </h5>
                <ul className="max-h-40 overflow-y-auto space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px] text-slate-600">
                  {gv.unmatchedCodes.length === 0 ? (
                    <li className="flex items-center gap-1 text-emerald-700">
                      <CheckCircle2 className="h-3 w-3" /> Zero unmatched codes
                    </li>
                  ) : (
                    gv.unmatchedCodes.map((c) => (
                      <li key={c.code} className="text-red-700">
                        <span className="font-mono font-bold">{c.code}</span> — {c.sourceLabel} ({c.rowCount} rows)
                      </li>
                    ))
                  )}
                </ul>
              </div>
            </div>

            {/* Documented Cleaning & Transformation Rules */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Automated Cleaning &amp; Validation Pipeline Rules
              </h4>
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50">
                {qualityReport.cleaningRules.map((rule) => (
                  <div key={rule.id} className="p-3 text-xs space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">{rule.title}</span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {rule.affectedRows.toLocaleString("en-US")} rows
                      </span>
                    </div>
                    <p className="text-slate-600">{rule.description}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Empty Columns & System Note */}
            {qualityReport.emptyColumns.length > 0 && (
              <p className="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-600">
                <strong>Empty placeholder columns detected:</strong>{" "}
                <code className="text-slate-800">{qualityReport.emptyColumns.join(", ")}</code>
              </p>
            )}

            <p className="text-[11px] text-slate-500">
              <strong>Technical architecture limit:</strong> {deploymentLimits.note}
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
