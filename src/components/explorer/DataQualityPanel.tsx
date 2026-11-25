"use client";

import { AlertTriangle, CheckCircle2, FileSpreadsheet, Globe2, RefreshCw } from "lucide-react";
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
  const gv = qualityReport.geoValidation;
  const confC = qualityReport.confRowsByCode["C"]?.count ?? 0;
  const flagE = qualityReport.flaggedRowsByCode["e"]?.count ?? 0;
  const flagU = qualityReport.flaggedRowsByCode["u"]?.count ?? 0;
  const observedRows = qualityReport.validCanonicalRows - qualityReport.missingValueRows;
  const missingPct =
    qualityReport.totalSourceRows > 0
      ? ((qualityReport.missingValueRows / qualityReport.totalSourceRows) * 100).toFixed(2)
      : "0.00";

  return (
    <div className="space-y-6">
      {/* Dataset Source Section */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-start">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-blue-700" />
              <h2 className="text-sm font-semibold text-slate-900">
                Active Source Dataset &amp; Schema Mapping
              </h2>
              <span className="rounded-full bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-medium text-blue-800">
                {qualityReport.isLosslessCompactSource
                  ? "Pre-Bundled Lossless Index (3.02 MB gz)"
                  : "Browser-Local Session"}
              </span>
            </div>
            <p className="text-xs text-slate-600">
              <strong className="font-medium text-slate-900">{qualityReport.sourceFileName}</strong>
              {qualityReport.structureId ? ` · ${qualityReport.structureId}` : ""} ·{" "}
              {(qualityReport.sourceFileSizeBytes / (1024 * 1024)).toFixed(2)} MB raw source
            </p>
            <p className="text-[11px] text-slate-500">
              Active adapter: <strong>{mapping.name}</strong> (geo: <code>{mapping.geoCodeColumn}</code>,
              time: <code>{mapping.yearColumn}</code>
              {mapping.monthColumn ? ` + ${mapping.monthColumn}` : ""}, measure:{" "}
              <code>{mapping.measureColumn}</code>)
            </p>
          </div>

          <button
            type="button"
            onClick={onSwitchDataset}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Clear / Load Another CSV
          </button>
        </div>

        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
          <strong>Architecture &amp; privacy note:</strong> {deploymentLimits.note}
        </p>
      </section>

      {/* Pre-Cleaning Data Quality KPI Grid */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          {
            label: "Total Source Rows",
            value: qualityReport.totalSourceRows.toLocaleString("en-US"),
            sub: `${qualityReport.droppedInvalidRows} invalid dropped`,
          },
          {
            label: "Observed Values",
            value: observedRows.toLocaleString("en-US"),
            sub: `${qualityReport.trueZeroRows.toLocaleString("en-US")} true zeros (0)`,
          },
          {
            label: "Missing / Null",
            value: qualityReport.missingValueRows.toLocaleString("en-US"),
            sub: `${missingPct}% — never coerced to 0`,
          },
          {
            label: "Confidential (C)",
            value: confC.toLocaleString("en-US"),
            sub: "Suppressed in Eurostat source",
          },
          {
            label: "Status Flags (e / u)",
            value: (flagE + flagU).toLocaleString("en-US"),
            sub: `${flagE.toLocaleString("en-US")} est. · ${flagU.toLocaleString("en-US")} low rel.`,
          },
          {
            label: "Composite Duplicates",
            value: qualityReport.duplicateKeyRows.toLocaleString("en-US"),
            sub: `${qualityReport.invalidNumericRows} non-numeric`,
          },
        ].map((c) => (
          <div
            key={c.label}
            className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs"
          >
            <div className="text-[11px] font-medium text-slate-500">{c.label}</div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900">
              {c.value}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">{c.sub}</div>
          </div>
        ))}
      </section>

      {/* GISCO NUTS Catalog Matching & Vintage Audit */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <Globe2 className="h-4 w-4 text-blue-700" />
          <h3 className="text-sm font-semibold text-slate-900">
            Eurostat GISCO NUTS Catalog Matching &amp; Vintage Audit
          </h3>
        </div>
        <p className="mt-1.5 text-xs text-slate-700">{gv.inferredVintageNote}</p>

        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
            <div className="font-semibold text-slate-900">
              Primary Catalog: {geographyCatalogs.primary.vintage} ({geographyCatalogs.primary.authority})
            </div>
            <p className="mt-1 text-slate-600">
              {geographyCatalogs.primary.entryCount.toLocaleString("en-US")} official entries bundled ·{" "}
              <strong className="text-slate-900">{gv.matchedPrimary2024Count}</strong> of{" "}
              {gv.totalDistinctGeoCodes} distinct CSV geo codes matched.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
            <div className="font-semibold text-slate-900">
              Legacy Fallback: {geographyCatalogs.fallback.vintage} ({geographyCatalogs.fallback.authority})
            </div>
            <p className="mt-1 text-slate-600">
              {geographyCatalogs.fallback.entryCount.toLocaleString("en-US")} entries bundled ·{" "}
              <strong className="text-amber-800">{gv.matchedFallback2021Count}</strong> legacy NUTS 2021
              codes · <strong>{gv.supranationalAggregateCount}</strong> supranational ·{" "}
              <strong className={gv.unmatchedCount > 0 ? "text-red-700" : "text-emerald-700"}>
                {gv.unmatchedCount}
              </strong>{" "}
              unmatched.
            </p>
          </div>
        </div>

        {gv.overlapWarnings.length > 0 && (
          <div className="mt-3 space-y-2">
            {gv.overlapWarnings.map((w) => (
              <div
                key={`${w.countryCode}-${w.year}`}
                className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <span>{w.message}</span>
              </div>
            ))}
          </div>
        )}

        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <div>
            <h4 className="text-xs font-semibold text-slate-800">
              Legacy NUTS 2021 Codes ({gv.legacyCodes.length})
            </h4>
            <ul className="mt-1.5 space-y-1 text-[11px] text-slate-600">
              {gv.legacyCodes.length === 0 ? (
                <li className="text-slate-400">None</li>
              ) : (
                gv.legacyCodes.map((c) => (
                  <li key={c.code}>
                    <span className="font-mono font-semibold text-amber-800">{c.code}</span> —{" "}
                    {c.sourceLabel} ({c.years.join(", ")})
                  </li>
                ))
              )}
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-semibold text-slate-800">
              Non-NUTS Supranational ({gv.supranationalCodes.length})
            </h4>
            <ul className="mt-1.5 space-y-1 text-[11px] text-slate-600">
              {gv.supranationalCodes.length === 0 ? (
                <li className="text-slate-400">None</li>
              ) : (
                gv.supranationalCodes.map((c) => (
                  <li key={c.code}>
                    <span className="font-mono font-semibold text-slate-800">{c.code}</span> —{" "}
                    {c.sourceLabel}
                  </li>
                ))
              )}
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-semibold text-slate-800">
              Unmatched Codes ({gv.unmatchedCodes.length})
            </h4>
            {gv.unmatchedCodes.length === 0 ? (
              <p className="mt-1.5 flex items-center gap-1 text-xs text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" /> Zero unmatched geographic codes.
              </p>
            ) : (
              <ul className="mt-1.5 space-y-1 text-[11px] text-red-700">
                {gv.unmatchedCodes.map((c) => (
                  <li key={c.code} className="font-mono">
                    {c.code} — {c.sourceLabel} ({c.rowCount} rows)
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* Cleaning Rules & Known Limitations */}
      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900">
            Documented Cleaning &amp; Transformation Rules
          </h3>
          <ul className="mt-3 space-y-2.5 text-xs">
            {qualityReport.cleaningRules.map((rule) => (
              <li key={rule.id} className="border-l-2 border-blue-600 pl-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">{rule.title}</span>
                  <span className="font-mono text-[11px] text-slate-500">
                    {rule.affectedRows.toLocaleString("en-US")} rows
                  </span>
                </div>
                <p className="mt-0.5 text-slate-600">{rule.description}</p>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900">
            Dataset Scope &amp; Analytical Limitations
          </h3>
          <ul className="mt-3 list-disc space-y-2 pl-4 text-xs text-slate-600">
            {qualityReport.limitations.map((lim, i) => (
              <li key={i}>{lim}</li>
            ))}
          </ul>
          {qualityReport.emptyColumns.length > 0 && (
            <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
              <strong>100% empty source placeholder columns:</strong>{" "}
              <code>{qualityReport.emptyColumns.join(", ")}</code>
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
