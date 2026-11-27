"use client";

import { useMemo } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Search,
  X,
} from "lucide-react";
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
  sortBy?: "periodKey" | "geoCode" | "value" | "countryCode";
  sortDir?: "asc" | "desc";
  onSortChange?: (
    sortBy: "periodKey" | "geoCode" | "value" | "countryCode",
    sortDir: "asc" | "desc"
  ) => void;
  searchFilter?: string;
  onSearchChange?: (val: string) => void;
}

function getPaginationItems(page: number, totalPages: number): Array<number | "..."> {
  if (totalPages <= 6) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  // Always: 1, 2, [current], N-1, N — no neighbours
  const show = new Set<number>([1, 2, totalPages - 1, totalPages]);
  if (page > 2 && page < totalPages - 1) show.add(page);

  const sorted = Array.from(show).sort((a, b) => a - b);
  const result: Array<number | "..."> = [];

  for (let i = 0; i < sorted.length; i++) {
    const curr = sorted[i]!;
    if (i > 0) {
      const prev = sorted[i - 1]!;
      if (curr - prev > 1) result.push("...");
    }
    result.push(curr);
  }

  return result;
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
  sortBy,
  sortDir = "asc",
  onSortChange,
  searchFilter,
  onSearchChange,
}: RecordsTableProps) {
  const paginationItems = useMemo(
    () => getPaginationItems(page, totalPages),
    [page, totalPages]
  );

  const handleHeaderClick = (col: "periodKey" | "geoCode" | "value" | "countryCode") => {
    if (!onSortChange) return;
    if (sortBy === col) {
      onSortChange(col, sortDir === "asc" ? "desc" : "asc");
    } else {
      onSortChange(col, col === "value" ? "desc" : "asc");
    }
  };

  const renderSortIndicator = (col: "periodKey" | "geoCode" | "value" | "countryCode") => {
    if (sortBy !== col) {
      return <ArrowUpDown className="ml-1 inline h-3 w-3 text-slate-300" />;
    }
    return sortDir === "desc" ? (
      <ArrowDown className="ml-1 inline h-3 w-3 text-blue-600 font-bold" />
    ) : (
      <ArrowUp className="ml-1 inline h-3 w-3 text-blue-600 font-bold" />
    );
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Filtered Data Records
          </h3>
          <p className="text-xs text-slate-500">
            Showing {rows.length.toLocaleString("en-US")} of {totalRows.toLocaleString("en-US")}{" "}
            matching rows · Click any row to highlight it on the chart
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onSearchChange && (
            <div className="relative w-44 sm:w-56">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchFilter ?? ""}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Filter table rows…"
                className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-7 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              {searchFilter && (
                <button
                  type="button"
                  onClick={() => onSearchChange("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label="Clear table search"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          )}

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
      </div>

      {rows.length === 0 ? (
        <div className="px-6 py-10 text-center text-xs text-slate-500">
          No records match the current filter combination.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                <th
                  onClick={() => handleHeaderClick("periodKey")}
                  className="min-w-[80px] cursor-pointer select-none px-4 py-2.5 hover:text-slate-900"
                  title="Sort by Period"
                >
                  Period {renderSortIndicator("periodKey")}
                </th>
                <th
                  onClick={() => handleHeaderClick("geoCode")}
                  className="min-w-[72px] cursor-pointer select-none px-4 py-2.5 hover:text-slate-900"
                  title="Sort by Geo Code"
                >
                  Geo Code {renderSortIndicator("geoCode")}
                </th>
                <th className="min-w-[140px] px-4 py-2.5">Region / Country</th>
                <th className="min-w-[72px] px-4 py-2.5">NUTS</th>
                <th className="min-w-[72px] px-4 py-2.5">Residence</th>
                <th
                  onClick={() => handleHeaderClick("value")}
                  className="min-w-[96px] cursor-pointer select-none px-4 py-2.5 text-right hover:text-slate-900"
                  title="Sort by Value"
                >
                  Value ({unitMeta.unitSymbol}) {renderSortIndicator("value")}
                </th>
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
                    <td className="px-3 py-2">
                      {obs.categories.c_resid === "DOM" ? (
                        <span className="inline-flex items-center rounded-sm bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                          Domestic
                        </span>
                      ) : obs.categories.c_resid === "FOR" ? (
                        <span className="inline-flex items-center rounded-sm bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                          Foreign
                        </span>
                      ) : obs.categories.c_resid === "TOTAL" ? (
                        <span className="inline-flex items-center rounded-sm bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          Total (DOM + FOR)
                        </span>
                      ) : (
                        <span className="text-slate-700">
                          {obs.categoryLabels.c_resid ?? obs.categories.c_resid ?? "—"}
                        </span>
                      )}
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
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
          <span className="font-medium text-slate-500">
            Page <span className="font-bold text-slate-800">{page}</span> of{" "}
            <span className="font-bold text-slate-800">{totalPages}</span>
          </span>

          <nav
            aria-label="Table pagination"
            className="flex flex-wrap items-center gap-1 sm:gap-1.5"
          >
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              aria-label="Previous page"
              className="inline-flex touch-manipulation items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Prev</span>
            </button>

            {paginationItems.map((item, idx) => {
              if (item === "...") {
                return (
                  <span
                    key={`ellipsis-${idx}`}
                    className="flex h-8 w-6 items-center justify-center font-mono text-xs text-slate-400 select-none"
                    aria-hidden="true"
                  >
                    …
                  </span>
                );
              }

              const isCurrent = item === page;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => onPageChange(item)}
                  aria-current={isCurrent ? "page" : undefined}
                  className={`inline-flex h-8 min-w-[2rem] touch-manipulation items-center justify-center rounded-lg border px-2 font-mono text-xs font-semibold transition ${
                    isCurrent
                      ? "border-blue-600 bg-blue-600 text-white shadow-2xs"
                      : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  {item}
                </button>
              );
            })}

            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              aria-label="Next page"
              className="inline-flex touch-manipulation items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <span className="hidden sm:inline">Next</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </nav>
        </div>
      )}
    </section>
  );
}
