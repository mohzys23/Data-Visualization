"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as d3 from "d3";
import type {
  ChartLineSeries,
  LineSeriesPoint,
  MeasureUnitMeta,
} from "@/lib/types/data";
import { SelectDropdown, type DropdownOption } from "@/components/ui/SelectDropdown";
import {
  formatCompactAxisTick,
  formatMetricValue,
  getSeriesColor,
  periodKeyToUtcDate,
  useContainerWidth,
} from "./chartUtils";

export interface SelectedChartFocus {
  geoCode: string;
  label: string;
  periodKey: string;
  value: number | null;
  isTrueZero: boolean;
  obsFlag: string | null;
  obsFlagLabel: string | null;
  confStatus: string | null;
  confStatusLabel: string | null;
}

interface D3MonthlyLineChartProps {
  periods: Array<{ periodKey: string; year: number; monthNumber: number; label: string }>;
  series: ChartLineSeries[];
  unitMeta: MeasureUnitMeta;
  aggregationExplanation: string;
  selectedGeoCode: string | null;
  onSelectFocus: (focus: SelectedChartFocus | null) => void;
  onRemoveGeo?: (geoCode: string) => void;
  viewLimit?: number | "all";
  onViewLimitChange?: (limit: number | "all") => void;
}

interface TooltipState {
  periodKey: string;
  periodLabel: string;
  xPos: number;
  yPos: number;
  entries: Array<{
    seriesId: string;
    label: string;
    geoCode: string;
    color: string;
    point: LineSeriesPoint;
  }>;
}

/**
 * Pure D3.js Multi-Series Monthly Line Chart:
 * - Ordered temporal axis (d3.scaleUtc) x quantitative axis (d3.scaleLinear).
 * - Uses d3.line().defined(d => d.value !== null) to break lines honestly on null/confidential gaps.
 * - Renders distinct hollow diamonds for genuine true zeros (0) vs. open rings for e/u flags
 *   vs. baseline warning ticks for missing/confidential months.
 */
export function D3MonthlyLineChart({
  periods,
  series,
  unitMeta,
  aggregationExplanation,
  selectedGeoCode,
  onSelectFocus,
  onRemoveGeo,
  viewLimit: externalViewLimit,
  onViewLimitChange,
}: D3MonthlyLineChartProps) {
  const { ref: containerRef, width } = useContainerWidth<HTMLDivElement>(820);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(new Set());
  const [hoveredSeriesId, setHoveredSeriesId] = useState<string | null>(null);
  const [showAllSeries, setShowAllSeries] = useState(false);
  const [internalViewLimit, setInternalViewLimit] = useState<number | "all">(() =>
    series.length > 20 ? 20 : "all"
  );
  const viewLimit = externalViewLimit ?? internalViewLimit;
  const setViewLimit = (limit: number | "all") => {
    setInternalViewLimit(limit);
    onViewLimitChange?.(limit);
  };

  // Rank series by total observed volume so Top 10/20/50/100 highlights the most significant regions
  const rankedSeries = useMemo(() => {
    return [...series].sort((a, b) => {
      const sumA = a.points.reduce((acc, pt) => acc + (pt.value ?? 0), 0);
      const sumB = b.points.reduce((acc, pt) => acc + (pt.value ?? 0), 0);
      return sumB - sumA;
    });
  }, [series]);

  const activeSeries = useMemo(() => {
    if (viewLimit === "all") return rankedSeries;
    return rankedSeries.slice(0, viewLimit);
  }, [rankedSeries, viewLimit]);

  // Stable color map based on activeSeries ranking so line, dots, and legend always match
  const seriesColorMap = useMemo(() => {
    const map = new Map<string, string>();
    activeSeries.forEach((s, idx) => {
      map.set(s.seriesId, getSeriesColor(idx));
    });
    return map;
  }, [activeSeries]);

  const limitOptions = useMemo<DropdownOption[]>(() => {
    const opts: DropdownOption[] = [];
    if (series.length > 10) opts.push({ value: "10", label: "Top 10" });
    if (series.length > 20) opts.push({ value: "20", label: "Top 20" });
    if (series.length > 50) opts.push({ value: "50", label: "Top 50" });
    if (series.length > 100) opts.push({ value: "100", label: "Top 100" });
    opts.push({ value: "all", label: `All (${series.length})` });
    return opts;
  }, [series.length]);

  // When a specific limit is selected (Top 10, Top 20, Top 50, Top 100), show all those legend chips.
  // For 'All' with > 20 places, show top 20 by default with an expand toggle to keep the UI clean.
  const displayedLegendSeries = useMemo(() => {
    if (viewLimit !== "all" || showAllSeries || activeSeries.length <= 20) {
      return activeSeries;
    }
    return activeSeries.slice(0, 20);
  }, [activeSeries, viewLimit, showAllSeries]);

  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  useEffect(() => {
    setHiddenIds(new Set());
    setTooltip(null);
  }, [series]);

  const visibleSeries = useMemo(
    () => activeSeries.filter((s) => !hiddenIds.has(s.seriesId)),
    [activeSeries, hiddenIds]
  );

  // On narrow mobile screens shrink chart height and use a tighter left margin
  // (the rotated y-axis title moves inside the SVG via a clip-safe offset).
  const isMobile = width < 480;
  const height = isMobile ? 300 : 400;
  const margin = useMemo(
    () =>
      isMobile
        ? { top: 20, right: 16, bottom: 48, left: 56 }
        : { top: 24, right: 28, bottom: 56, left: 78 },
    [isMobile]
  );

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const svg = d3.select(svgEl);
    svg.selectAll("*").remove();

    if (visibleSeries.length === 0 || periods.length === 0) return;

    const innerW = Math.max(240, width - margin.left - margin.right);
    const innerH = Math.max(180, height - margin.top - margin.bottom);

    const periodDates = periods.map((p) => periodKeyToUtcDate(p.periodKey));
    const minDate = periodDates[0]!;
    const maxDate = periodDates[periodDates.length - 1]!;

    const xPad = 18;
    const xScale = d3.scaleUtc().domain([minDate, maxDate]).range([xPad, innerW - xPad]);

    const observedVals: number[] = [];
    for (const s of visibleSeries) {
      for (const pt of s.points) {
        if (pt.value !== null) observedVals.push(pt.value);
      }
    }

    const isDiverging = unitMeta.scaleType === "interval";
    let yMin = observedVals.length > 0 ? Math.min(...observedVals) : 0;
    let yMax = observedVals.length > 0 ? Math.max(...observedVals) : 100;
    yMin = Math.min(0, yMin);
    if (isDiverging) yMax = Math.max(0, yMax);
    if (yMin === yMax) yMax = yMin + 10;

    const yScale = d3.scaleLinear().domain([yMin, yMax]).nice(6).range([innerH, 0]);
    const g = svg.append("g").attr("transform", `translate(${margin.left},${margin.top})`);

    // Horizontal gridlines
    g.append("g")
      .selectAll("line")
      .data(yScale.ticks(6))
      .join("line")
      .attr("x1", 0)
      .attr("x2", innerW)
      .attr("y1", (d) => yScale(d))
      .attr("y2", (d) => yScale(d))
      .attr("stroke", (d) => (d === 0 && isDiverging ? "#475569" : "#e2e8f0"))
      .attr("stroke-width", (d) => (d === 0 && isDiverging ? 1.4 : 1))
      .attr("stroke-dasharray", (d) => (d === 0 ? "none" : "3,3"));

    // Vertical year boundary gridlines (subtle January anchors)
    const yearTicks = d3.utcYear.range(minDate, d3.utcMonth.offset(maxDate, 1));
    g.append("g")
      .selectAll("line.yr-grid")
      .data(yearTicks)
      .join("line")
      .attr("class", "yr-grid")
      .attr("x1", (d) => xScale(d))
      .attr("x2", (d) => xScale(d))
      .attr("y1", 0)
      .attr("y2", innerH)
      .attr("stroke", "#f1f5f9")
      .attr("stroke-width", 1);

    // Smart non-overlapping X Axis ticks (minimum ~95px per label)
    const maxLabels = Math.max(3, Math.floor((innerW - xPad * 2) / 96));
    const totalMonthsSpan = Math.max(
      1,
      (maxDate.getUTCFullYear() - minDate.getUTCFullYear()) * 12 +
        (maxDate.getUTCMonth() - minDate.getUTCMonth()) +
        1
    );
    const candidateSteps = [1, 2, 3, 6, 12, 24];
    const stepMonths =
      candidateSteps.find((s) => Math.ceil(totalMonthsSpan / s) <= maxLabels) ?? 24;

    const xTickValues =
      stepMonths >= 12
        ? d3.utcYear.every(stepMonths / 12)?.range(minDate, d3.utcMonth.offset(maxDate, 1)) ?? []
        : d3.utcMonth.every(stepMonths)?.range(minDate, d3.utcMonth.offset(maxDate, 1)) ?? [];

    const xFormat =
      stepMonths >= 12
        ? d3.utcFormat("%Y")
        : totalMonthsSpan > 18
          ? d3.utcFormat("%b '%y")
          : d3.utcFormat("%b %Y");

    g.append("g")
      .attr("transform", `translate(0,${innerH})`)
      .call(
        d3
          .axisBottom<Date>(xScale)
          .tickValues(xTickValues.length >= 2 ? xTickValues : periodDates.filter((_, i) => i % Math.max(1, Math.ceil(periodDates.length / maxLabels)) === 0))
          .tickFormat((d) => xFormat(d))
          .tickPadding(8)
      )
      .call((axisG) => {
        axisG.selectAll("text").attr("fill", "#475569").attr("font-size", isMobile ? "10px" : "11px").attr("font-weight", "500");
        axisG.selectAll("path, line").attr("stroke", "#cbd5e1");
      });

    // Y Axis
    g.append("g")
      .call(
        d3
          .axisLeft(yScale)
          .ticks(6)
          .tickFormat((d) => formatCompactAxisTick(d, unitMeta))
      )
      .call((axisG) => {
        axisG.selectAll("text").attr("fill", "#475569").attr("font-size", isMobile ? "10px" : "11px");
        axisG.selectAll("path, line").attr("stroke", "#94a3b8");
      });

    // Axis titles
    g.append("text")
      .attr("transform", "rotate(-90)")
      .attr("x", -innerH / 2)
      .attr("y", -(margin.left - 14))   // stays inside SVG on any margin width
      .attr("text-anchor", "middle")
      .attr("fill", "#334155")
      .attr("font-size", isMobile ? "10px" : "11px")
      .attr("font-weight", "600")
      .text(`${unitMeta.label} (${unitMeta.unitSymbol})`);

    g.append("text")
      .attr("x", innerW / 2)
      .attr("y", innerH + (isMobile ? 36 : 42))
      .attr("text-anchor", "middle")
      .attr("fill", "#334155")
      .attr("font-size", isMobile ? "10px" : "11px")
      .attr("font-weight", "600")
      .text("Month (Ordered Temporal Period)");

    // D3 line generator breaking cleanly on null observations
    const lineGen = d3
      .line<LineSeriesPoint>()
      .defined((d) => d.value !== null)
      .x((d) => xScale(periodKeyToUtcDate(d.periodKey)))
      .y((d) => yScale(d.value as number));

    visibleSeries.forEach((s, idx) => {
      const color = seriesColorMap.get(s.seriesId) ?? getSeriesColor(idx);
      const isEmphasized =
        (!hoveredSeriesId && !selectedGeoCode) ||
        hoveredSeriesId === s.seriesId ||
        selectedGeoCode === s.geoCode;
      const opacity = isEmphasized ? 1 : 0.2;

      g.append("path")
        .datum(s.points)
        .attr("fill", "none")
        .attr("stroke", color)
        .attr("stroke-width", isEmphasized ? 2.4 : 1.5)
        .attr("stroke-opacity", opacity)
        .attr("stroke-linejoin", "round")
        .attr("stroke-linecap", "round")
        .attr("d", lineGen);

      // Observed normal dots when <= 48 months
      if (periods.length <= 48) {
        const normalPts = s.points.filter(
          (p) => p.value !== null && !p.isTrueZero && !p.obsFlag
        );
        g.selectAll(`circle.pt-${idx}`)
          .data(normalPts)
          .join("circle")
          .attr("cx", (d) => xScale(periodKeyToUtcDate(d.periodKey)))
          .attr("cy", (d) => yScale(d.value as number))
          .attr("r", isEmphasized ? 3 : 2)
          .attr("fill", color)
          .attr("fill-opacity", opacity);
      }

      // Flagged observations (e = estimated, u = low reliability)
      const flaggedPts = s.points.filter((p) => p.value !== null && p.obsFlag !== null);
      g.selectAll(`circle.flag-${idx}`)
        .data(flaggedPts)
        .join("circle")
        .attr("cx", (d) => xScale(periodKeyToUtcDate(d.periodKey)))
        .attr("cy", (d) => yScale(d.value as number))
        .attr("r", 4.5)
        .attr("fill", "#ffffff")
        .attr("stroke", color)
        .attr("stroke-width", 2)
        .attr("stroke-dasharray", (d) => (d.obsFlag === "u" ? "2,1.5" : "none"))
        .attr("opacity", opacity);

      // Genuine true zero (0) observations -> hollow diamond at y = 0
      const zeroPts = s.points.filter((p) => p.isTrueZero && p.value === 0);
      g.selectAll(`path.zero-${idx}`)
        .data(zeroPts)
        .join("path")
        .attr(
          "transform",
          (d) => `translate(${xScale(periodKeyToUtcDate(d.periodKey))},${yScale(0)})`
        )
        .attr("d", d3.symbol().type(d3.symbolDiamond).size(54)())
        .attr("fill", "#ffffff")
        .attr("stroke", color)
        .attr("stroke-width", 2)
        .attr("opacity", opacity);

      // Missing / confidential observations -> explicit tick on bottom gap band
      const missingPts = s.points.filter((p) => p.value === null);
      g.selectAll(`line.miss-${idx}`)
        .data(missingPts)
        .join("line")
        .attr("x1", (d) => xScale(periodKeyToUtcDate(d.periodKey)))
        .attr("x2", (d) => xScale(periodKeyToUtcDate(d.periodKey)))
        .attr("y1", innerH - 7)
        .attr("y2", innerH)
        .attr("stroke", (d) => (d.confStatus === "C" ? "#dc2626" : "#d97706"))
        .attr("stroke-width", 2)
        .attr("stroke-opacity", 0.75);
    });

    const guideLine = g
      .append("line")
      .attr("y1", 0)
      .attr("y2", innerH)
      .attr("stroke", "#475569")
      .attr("stroke-width", 1)
      .attr("stroke-dasharray", "3,3")
      .style("opacity", 0);

    const bisectDate = d3.bisector<Date, Date>((d) => d).center;

    g.append("rect")
      .attr("width", innerW)
      .attr("height", innerH)
      .attr("fill", "transparent")
      .style("cursor", "crosshair")
      .on("mousemove", (event: MouseEvent) => {
        const [mx, my] = d3.pointer(event);
        const hoveredDate = xScale.invert(mx);
        const idx = Math.max(0, Math.min(periods.length - 1, bisectDate(periodDates, hoveredDate)));
        const period = periods[idx];
        const targetDate = periodDates[idx];
        if (!period || !targetDate) return;

        const gx = xScale(targetDate);
        guideLine.attr("x1", gx).attr("x2", gx).style("opacity", 1);

        const entries = visibleSeries
          .map((s, sIdx) => {
            const pt = s.points[idx];
            if (!pt) return null;
            return {
              seriesId: s.seriesId,
              label: s.label,
              geoCode: s.geoCode,
              color: seriesColorMap.get(s.seriesId) ?? getSeriesColor(sIdx),
              point: pt,
            };
          })
          .filter((e): e is NonNullable<typeof e> => e !== null)
          // Sort entries descending by the hovered month value so tooltip matches visual line height top-to-bottom
          .sort((a, b) => {
            const aVal = a.point.value;
            const bVal = b.point.value;
            if (aVal === null && bVal === null) return 0;
            if (aVal === null) return 1;
            if (bVal === null) return -1;
            return bVal - aVal;
          });

        setTooltip({
          periodKey: period.periodKey,
          periodLabel: period.label,
          xPos: gx + margin.left,
          yPos: Math.max(16, Math.min(height - 140, my + margin.top)),
          entries,
        });
      })
      .on("mouseleave", () => {
        guideLine.style("opacity", 0);
        setTooltip(null);
      })
      .on("click", (event: MouseEvent) => {
        const [mx, my] = d3.pointer(event);
        const hoveredDate = xScale.invert(mx);
        const idx = Math.max(0, Math.min(periods.length - 1, bisectDate(periodDates, hoveredDate)));
        const period = periods[idx];
        if (!period) return;

        let best: SelectedChartFocus | null = null;
        let bestDist = Infinity;
        for (const s of visibleSeries) {
          const pt = s.points[idx];
          if (!pt) continue;
          const py = pt.value !== null ? yScale(pt.value) : innerH;
          const dist = Math.abs(py - my);
          if (dist < bestDist) {
            bestDist = dist;
            best = {
              geoCode: s.geoCode,
              label: s.label,
              periodKey: pt.periodKey,
              value: pt.value,
              isTrueZero: pt.isTrueZero,
              obsFlag: pt.obsFlag,
              obsFlagLabel: pt.obsFlagLabel,
              confStatus: pt.confStatus,
              confStatusLabel: pt.confStatusLabel,
            };
          }
        }
        if (best) onSelectFocus(best);
      });
  }, [
    periods,
    series,
    visibleSeries,
    hiddenIds,
    seriesColorMap,
    width,
    height,
    isMobile,
    margin,
    unitMeta,
    hoveredSeriesId,
    selectedGeoCode,
    onSelectFocus,
  ]);

  const toggleSeries = (id: string) => {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (series.length === 0 || periods.length === 0) {
    return (
      <div className="flex h-72 flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-6 text-center">
        <p className="text-sm font-medium text-slate-700">
          No monthly observations match your active filters.
        </p>
        <p className="mt-1 max-w-md text-xs text-slate-500">
          Select monthly periods (M01–M12) and regions with observations. Note that NUTS 3 data begins in 2024 and EU27_2020 only reports annual TOTAL rows.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Top Controls Using Our SelectDropdown Component */}
      {series.length > 10 && (
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 pb-2.5">
          <div className="flex items-end gap-3">
            <div className="w-36">
              <SelectDropdown
                id="line-limit-select"
                label="Show"
                value={String(viewLimit)}
                options={limitOptions}
                onChange={(val) => setViewLimit(val === "all" ? "all" : Number(val))}
              />
            </div>
            <span className="mb-2 text-[11px] text-slate-500">
              Showing {activeSeries.length} of {series.length} lines (ranked by volume)
            </span>
          </div>
        </div>
      )}

      {/* Interactive Legend (Unified toggle + remove) */}
      <div className="flex flex-wrap items-center gap-2">
        {displayedLegendSeries.map((s, idx) => {
          const color = seriesColorMap.get(s.seriesId) ?? getSeriesColor(idx);
          const isHidden = hiddenIds.has(s.seriesId);
          const isSelected = selectedGeoCode === s.geoCode;
          return (
            <div
              key={s.seriesId}
              onMouseEnter={() => setHoveredSeriesId(s.seriesId)}
              onMouseLeave={() => setHoveredSeriesId(null)}
              className={`inline-flex touch-manipulation items-center gap-1.5 rounded-full border pl-3 pr-2 py-1 text-xs font-medium transition ${
                isHidden
                  ? "border-slate-200 bg-slate-100 text-slate-400"
                  : isSelected
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"
              }`}
            >
              <button
                type="button"
                onClick={() => toggleSeries(s.seriesId)}
                className={`inline-flex items-center gap-1.5 ${isHidden ? "line-through" : ""}`}
                title="Click to show/hide line"
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: isHidden ? "#cbd5e1" : color }}
                />
                <span className="max-w-[220px] truncate">{s.label}</span>
                {s.missingCount > 0 && (
                  <span className="text-[11px] opacity-75">({s.missingCount} gap)</span>
                )}
              </button>
              {onRemoveGeo && (
                <button
                  type="button"
                  onClick={() => onRemoveGeo(s.geoCode)}
                  aria-label={`Remove ${s.label}`}
                  title="Remove place"
                  className={`ml-1 rounded-full p-0.5 transition ${
                    isSelected
                      ? "text-slate-300 hover:bg-slate-700 hover:text-white"
                      : "text-slate-400 hover:bg-red-50 hover:text-red-600"
                  }`}
                >
                  <span className="block text-sm leading-none font-bold">×</span>
                </button>
              )}
            </div>
          );
        })}
        {viewLimit === "all" && activeSeries.length > 20 && (
          <button
            type="button"
            onClick={() => setShowAllSeries((v) => !v)}
            className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-blue-700 hover:bg-slate-100"
          >
            {showAllSeries ? "Show fewer places" : `+${activeSeries.length - 20} more places`}
          </button>
        )}
      </div>

      {/* Responsive SVG + Tooltip */}
      <div ref={containerRef} className="relative w-full">
        <svg
          ref={svgRef}
          width={width}
          height={height}
          role="img"
          aria-label={`Monthly D3 line chart of ${unitMeta.label} across selected regions`}
          className="overflow-visible"
        />

        {tooltip && tooltip.entries.length > 0 && (
          <div
            className="pointer-events-none absolute z-20 w-72 rounded-lg border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur-xs"
            style={{
              left: tooltip.xPos > width * 0.58 ? Math.max(8, tooltip.xPos - 300) : tooltip.xPos + 14,
              top: Math.max(8, Math.min(height - 170, tooltip.yPos - 20)),
            }}
          >
            <div className="mb-1.5 flex items-center justify-between border-b border-slate-100 pb-1">
              <span className="text-xs font-semibold text-slate-900">{tooltip.periodLabel}</span>
              <span className="font-mono text-[10px] text-slate-500">{tooltip.periodKey}</span>
            </div>
            <ul className="space-y-1.5 text-xs">
              {tooltip.entries.slice(0, 8).map((entry) => (
                <li key={entry.seriesId} className="flex items-start justify-between gap-2">
                  <span className="flex items-center gap-1.5 truncate text-slate-700">
                    <span
                      className="mt-0.5 h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: entry.color }}
                    />
                    <span className="truncate">{entry.label}</span>
                  </span>
                  <span className="shrink-0 text-right font-mono font-medium tabular-nums text-slate-900">
                    {entry.point.value === null ? (
                      <span className="text-red-700">
                        {entry.point.confStatus === "C" ? "Confidential (C)" : "Missing"}
                      </span>
                    ) : (
                      <>
                        {formatMetricValue(entry.point.value, unitMeta)}
                        {entry.point.isTrueZero && (
                          <span className="ml-1 rounded bg-slate-100 px-1 text-[10px] text-slate-700">
                            true 0
                          </span>
                        )}
                        {entry.point.obsFlag && (
                          <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] text-amber-800">
                            {entry.point.obsFlag}
                          </span>
                        )}
                      </>
                    )}
                  </span>
                </li>
              ))}
              {tooltip.entries.length > 8 && (
                <li className="text-[11px] text-slate-500">
                  +{tooltip.entries.length - 8} more series…
                </li>
              )}
            </ul>
            <p className="mt-2 border-t border-slate-100 pt-1 text-[10px] text-slate-500">
              Click any point to inspect in Details-on-Demand &amp; highlight in table.
            </p>
          </div>
        )}
      </div>

      {/* Encoding Legend & Aggregation Disclosure */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 bg-blue-700" />
            Reported values (line breaks on missing data)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rotate-45 border-2 border-blue-700 bg-white" />
            True zero
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-blue-700 bg-white" />
            Quality warning
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-0.5 bg-red-600" />
            Missing or withheld
          </span>
        </div>
        <span className="text-xs text-slate-500">{aggregationExplanation}</span>
      </div>
    </div>
  );
}
