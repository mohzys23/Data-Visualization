"use client";

import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import type { CanonicalObservation, MeasureUnitMeta } from "@/lib/types/data";
import { formatMetricValue } from "@/components/charts/chartUtils";

interface RecordsTableProps {
  rows: CanonicalObservation[];
  page: number;
  totalRows: number;
  totalPages: number;
  unitMeta: MeasureUnitMeta;
  selectedGeoCode: string | null;
  selectedPeriodKey: string | null;
  exporting: boolean;
  onPageChange: (page: number) => void;
  onExportCsv: () => void;
  onRowSelect: (obs: CanonicalObservation) => void;
}

export function RecordsTable({
  rows,
  page,
  totalRows,
  totalPages,
  unitMeta,
  selectedGeoCode,
  selectedPeriodKey,
  exporting,
  onPageChange,
  onExportCsv,
  onRowSelect,
}: RecordsTableProps) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Filtered Canonical Observations
          </h3>
          <p className="text-xs text-slate-500">
            Showing {rows.length.toLocaleString("en-US")} of {totalRows.toLocaleString("en-US")}{" "}
            matching rows · Click any row for Details-on-Demand &amp; chart coordination
          </p>
        </div>
        <button
          type="button"
          disabled={exporting || totalRows === 0}
          onClick={onExportCsv}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5" />
          {exporting ? "Exporting CSV…" : "Export Filtered CSV"}
        </button>
      </div>

      {rows.length === 0 ? (
        <div className="px-6 py-10 text-center text-xs text-slate-500">
          No observations match the current filter combination.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                <th className="min-w-[80px] px-4 py-2.5">Period</th>
                <th className="min-w-[72px] px-4 py-2.5">Geo Code</th>
                <th className="min-w-[140px] px-4 py-2.5">Region / Country</th>
                <th className="min-w-[72px] px-4 py-2.5">NUTS</th>
                <th className="min-w-[72px] px-4 py-2.5">Residence</th>
                <th className="min-w-[96px] px-4 py-2.5 text-right">Value ({unitMeta.unitSymbol})</th>
                <th className="min-w-[108px] px-4 py-2.5">Status / Flags</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((obs) => {
                const isHighlighted =
                  selectedGeoCode === obs.geoCode &&
                  (!selectedPeriodKey || selectedPeriodKey === obs.periodKey);
                return (
                  <tr
                    key={obs.id}
                    onClick={() => onRowSelect(obs)}
                    className={`cursor-pointer transition ${
                      isHighlighted ? "bg-blue-50/90" : "hover:bg-slate-50"
                    }`}
                  >
                    <td className="px-3 py-2 font-mono text-slate-800">{obs.periodKey}</td>
                    <td className="px-3 py-2 font-mono font-medium text-slate-900">
                      {obs.geoCode}
                    </td>
                    <td className="px-3 py-2 text-slate-800">
                      <span className="font-medium">{obs.geoLabel}</span>
                      {obs.countryName && obs.nutsLevel !== 0 && (
                        <span className="ml-1.5 text-[11px] text-slate-500">
                          ({obs.countryName})
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">
                        {obs.nutsLevel !== null ? `NUTS ${obs.nutsLevel}` : "Non-NUTS"}
                      </span>
                      {obs.geoMatchStatus === "matched_2021_legacy" && (
                        <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                          2021
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      {obs.categoryLabels.c_resid ?? obs.categories.c_resid ?? "—"}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-medium tabular-nums">
                      {obs.value === null ? (
                        <span className="text-red-700">null</span>
                      ) : obs.isTrueZero ? (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-800">
                          0 (true zero)
                        </span>
                      ) : (
                        <span className={obs.value < 0 ? "text-rose-700" : "text-slate-900"}>
                          {formatMetricValue(obs.value, unitMeta)}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap items-center gap-1">
                        {obs.confStatus && (
                          <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-medium text-red-800">
                            {obs.confStatus}: {obs.confStatusLabel ?? "confidential"}
                          </span>
                        )}
                        {obs.obsFlag && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-900">
                            {obs.obsFlag}: {obs.obsFlagLabel ?? obs.obsFlag}
                          </span>
                        )}
                        {!obs.confStatus && !obs.obsFlag && (
                          <span className="text-[11px] text-slate-400">—</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
          <span>
            Page <strong>{page}</strong> of <strong>{totalPages}</strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              className="inline-flex touch-manipulation items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-medium hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" /> Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              className="inline-flex touch-manipulation items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-medium hover:bg-slate-50 disabled:opacity-40"
            >
              Next <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
