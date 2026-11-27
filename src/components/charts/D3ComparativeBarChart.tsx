"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as d3 from "d3";
import { Search, X } from "lucide-react";
import type { ComparativeBarItem, MeasureUnitMeta } from "@/lib/types/data";
import { SelectDropdown, type DropdownOption } from "@/components/ui/SelectDropdown";
import {
  formatCompactAxisTick,
  formatMetricValue,
  useContainerWidth,
} from "./chartUtils";

interface D3ComparativeBarChartProps {
  items: ComparativeBarItem[];
  unitMeta: MeasureUnitMeta;
  aggregationNote: string;
  selectedGeoCode: string | null;
  onSelectGeo: (geoCode: string, item: ComparativeBarItem) => void;
  viewLimit?: number | "all";
  onViewLimitChange?: (limit: number | "all") => void;
}

type SortOrder = "default" | "desc" | "asc" | "alpha";

/**
 * Pure D3.js Horizontal Comparative Bar Chart:
 * - Uses d3.scaleBand x d3.scaleLinear with aligned baseline (diverging at 0 for PCH_PRE).
 * - Direct render without fixed-height or internal scrollbars.
 * - Interactive limit selection (Top 20, Top 50, Top 100, All) via custom SelectDropdown.
 * - Sorting and quick in-chart search filter.
 */
export function D3ComparativeBarChart({
  items,
  unitMeta,
  aggregationNote,
  selectedGeoCode,
  onSelectGeo,
  viewLimit: externalViewLimit,
  onViewLimitChange,
}: D3ComparativeBarChartProps) {
  const { ref: containerRef, width } = useContainerWidth<HTMLDivElement>(820);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const [hovered, setHovered] = useState<{ item: ComparativeBarItem; x: number; y: number } | null>(
    null
  );
  const [internalViewLimit, setInternalViewLimit] = useState<number | "all">(() =>
    items.length > 20 ? 20 : "all"
  );
  const viewLimit = externalViewLimit ?? internalViewLimit;
  const setViewLimit = (limit: number | "all") => {
    setInternalViewLimit(limit);
    onViewLimitChange?.(limit);
  };
  const [sortOrder, setSortOrder] = useState<SortOrder>("default");
  const [searchFilter, setSearchFilter] = useState("");

  const isYearComparison = useMemo(
    () => items.some((it) => it.key.includes("::")),
    [items]
  );

  // Filter by user search if provided
  const filteredItems = useMemo(() => {
    if (!searchFilter.trim()) return items;
    const q = searchFilter.toLowerCase().trim();
    return items.filter(
      (d) =>
        d.label.toLowerCase().includes(q) ||
        d.geoCode.toLowerCase().includes(q) ||
        (d.countryCode && d.countryCode.toLowerCase().includes(q))
    );
  }, [items, searchFilter]);

  // Apply sorting
  const sortedItems = useMemo(() => {
    const list = [...filteredItems];
    if (sortOrder === "desc") {
      return list.sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity));
    }
    if (sortOrder === "asc") {
      return list.sort((a, b) => (a.value ?? -Infinity) - (b.value ?? -Infinity));
    }
    if (sortOrder === "alpha") {
      return list.sort((a, b) => a.label.localeCompare(b.label));
    }
    return list; // "default" preserves upstream sort
  }, [filteredItems, sortOrder]);

  // Slice to active view limit
  const displayItems = useMemo(() => {
    if (viewLimit === "all") return sortedItems;
    return sortedItems.slice(0, viewLimit);
  }, [sortedItems, viewLimit]);

  // On mobile (< 480 px) shrink the left label area; labels truncate shorter.
  const isMobile = width < 480;
  const margin = useMemo(
    () =>
      isMobile
        ? { top: 16, right: 64, bottom: 44, left: 140 }
        : { top: 16, right: 96, bottom: 44, left: 215 },
    [isMobile]
  );

  const barHeight = 28;
  const height = Math.max(220, displayItems.length * barHeight + margin.top + margin.bottom);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const svg = d3.select(svgEl);
    svg.selectAll("*").remove();

    if (displayItems.length === 0) return;

    const innerW = Math.max(180, width - margin.left - margin.right);
    const innerH = Math.max(120, height - margin.top - margin.bottom);
    const g = svg.append("g").attr("transform", `translate(${margin.left},${margin.top})`);

    const yScale = d3
      .scaleBand()
      .domain(displayItems.map((d) => d.key))
      .range([0, innerH])
      .padding(0.24);

    // Lock horizontal scale to global items range for stable visual comparison across limits
    const allVals = items.map((d) => d.value).filter((v): v is number => v !== null);
    const xMin = allVals.length > 0 ? Math.min(0, ...allVals) : 0;
    let xMax = allVals.length > 0 ? Math.max(0, ...allVals) : 100;
    if (xMin === xMax) xMax = xMin + 10;

    const xScale = d3.scaleLinear().domain([xMin, xMax]).nice(5).range([0, innerW]);

    // Background dashed gridlines
    g.append("g")
      .selectAll("line")
      .data(xScale.ticks(5))
      .join("line")
      .attr("x1", (d) => xScale(d))
      .attr("x2", (d) => xScale(d))
      .attr("y1", 0)
      .attr("y2", innerH)
      .attr("stroke", (d) => (d === 0 ? "#475569" : "#e2e8f0"))
      .attr("stroke-width", (d) => (d === 0 ? 1.4 : 1))
      .attr("stroke-dasharray", (d) => (d === 0 ? "none" : "3,3"));

    // Bottom horizontal axis
    g.append("g")
      .attr("transform", `translate(0,${innerH})`)
      .call(
        d3
          .axisBottom(xScale)
          .ticks(5)
          .tickFormat((d) => formatCompactAxisTick(d, unitMeta))
      )
      .call((axisG) => {
        axisG.selectAll("text").attr("fill", "#475569").attr("font-size", isMobile ? "10px" : "11px");
        axisG.selectAll("path, line").attr("stroke", "#94a3b8");
      });

    // Bottom axis title
    g.append("text")
      .attr("x", innerW / 2)
      .attr("y", innerH + 36)
      .attr("text-anchor", "middle")
      .attr("fill", "#334155")
      .attr("font-size", isMobile ? "10px" : "11px")
      .attr("font-weight", "600")
      .text(`${unitMeta.label} (${unitMeta.unitSymbol})`);

    const labelByKey = new Map(
      displayItems.map((d) => [
        d.key,
        // Truncate shorter on mobile where margin.left is tighter
        d.label.length > (isMobile ? 18 : 28)
          ? `${d.label.slice(0, isMobile ? 17 : 27)}…`
          : d.label,
      ])
    );

    // Left vertical place labels
    g.append("g")
      .call(d3.axisLeft(yScale).tickFormat((k) => labelByKey.get(k) ?? k))
      .call((axisG) => {
        axisG.selectAll("text").attr("fill", "#1e293b").attr("font-size", isMobile ? "10px" : "11px");
        axisG.selectAll("path, line").attr("stroke", "#cbd5e1");
      });

    const zeroX = xScale(0);

    const rowG = g
      .selectAll("g.bar-row")
      .data(displayItems)
      .join("g")
      .attr("class", "bar-row")
      .style("cursor", "pointer")
      .on("mousemove", (event: MouseEvent, d) => {
        if (!containerRef.current) return;
        const [mx, my] = d3.pointer(event, containerRef.current);
        setHovered({ item: d, x: mx, y: my });
      })
      .on("mouseleave", () => setHovered(null))
      .on("click", (_e: MouseEvent, d) => onSelectGeo(d.geoCode, d));

    rowG.each(function (d) {
      const group = d3.select(this);
      const y = yScale(d.key) ?? 0;
      const bh = yScale.bandwidth();
      const isSelected = selectedGeoCode === d.geoCode;

      if (d.value === null) {
        group
          .append("rect")
          .attr("x", zeroX + 2)
          .attr("y", y + 2)
          .attr("width", Math.min(140, Math.max(40, innerW - zeroX - 4)))
          .attr("height", Math.max(8, bh - 4))
          .attr("fill", "#fef2f2")
          .attr("stroke", "#fca5a5")
          .attr("stroke-dasharray", "3,2")
          .attr("rx", 3);

        group
          .append("text")
          .attr("x", zeroX + 8)
          .attr("y", y + bh / 2 + 4)
          .attr("fill", "#b91c1c")
          .attr("font-size", "10px")
          .attr("font-weight", "500")
          .text("Suppressed / No data");
        return;
      }

      const barX = d.value >= 0 ? zeroX : xScale(d.value);
      const barW = Math.max(d.isTrueZero ? 3 : 2, Math.abs(xScale(d.value) - zeroX));
      const fill = d.isTrueZero
        ? "#64748b"
        : d.value < 0
          ? "#be123c"
          : isSelected
            ? "#0f172a"
            : "#1d4ed8";

      group
        .append("rect")
        .attr("x", barX)
        .attr("y", y)
        .attr("width", barW)
        .attr("height", bh)
        .attr("fill", fill)
        .attr("fill-opacity", selectedGeoCode && !isSelected ? 0.4 : 0.92)
        .attr("rx", 3);

      group
        .append("text")
        .attr("x", d.value >= 0 ? barX + barW + 6 : barX - 6)
        .attr("y", y + bh / 2 + 4)
        .attr("text-anchor", d.value >= 0 ? "start" : "end")
        .attr("fill", "#334155")
        .attr("font-size", "10.5px")
        .attr("font-family", "var(--font-mono), monospace")
        .text(d.isTrueZero ? "0 (true zero)" : formatMetricValue(d.value, unitMeta));
    });
  }, [
    displayItems,
    items,
    width,
    height,
    isMobile,
    margin,
    unitMeta,
    selectedGeoCode,
    onSelectGeo,
    containerRef,
  ]);

  const limitOptions = useMemo<DropdownOption[]>(() => {
    const opts: DropdownOption[] = [];
    if (items.length > 10) opts.push({ value: "10", label: "Top 10" });
    if (items.length > 20) opts.push({ value: "20", label: "Top 20" });
    if (items.length > 50) opts.push({ value: "50", label: "Top 50" });
    if (items.length > 100) opts.push({ value: "100", label: "Top 100" });
    opts.push({ value: "all", label: `All (${items.length})` });
    return opts;
  }, [items.length]);

  const sortOptions = useMemo<DropdownOption[]>(
    () => [
      { value: "default", label: "Default Order" },
      { value: "desc", label: "Highest First" },
      { value: "asc", label: "Lowest First" },
      { value: "alpha", label: "A–Z (Alphabetical)" },
    ],
    []
  );

  const entityNoun = isYearComparison ? "entries" : "places";

  if (items.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-sm text-slate-600">
        No comparative bars match the active filters.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Top Controls Using Our SelectDropdown Component */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 pb-3 pt-1">
        <div className="flex flex-wrap items-end gap-3">
          {items.length > 10 && (
            <div className="w-36">
              <SelectDropdown
                id="bar-limit-select"
                label="Show"
                value={String(viewLimit)}
                options={limitOptions}
                onChange={(val) => setViewLimit(val === "all" ? "all" : Number(val))}
              />
            </div>
          )}

          <div className="w-44">
            <SelectDropdown
              id="bar-sort-select"
              label="Sort"
              value={sortOrder}
              options={sortOptions}
              onChange={(val) => setSortOrder(val as SortOrder)}
            />
          </div>
        </div>

        {items.length > 15 && (
          <div className="w-48">
            <span className="mb-1 block text-[11px] font-medium text-slate-700">Search</span>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                placeholder="Search places in chart..."
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-7 text-xs text-slate-800 placeholder-slate-400 transition-colors focus:border-blue-600 focus:outline-hidden"
              />
              {searchFilter && (
                <button
                  type="button"
                  onClick={() => setSearchFilter("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  aria-label="Clear place search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {displayItems.length === 0 ? (
        <div className="flex h-40 flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-600">
          <p>No places match &ldquo;{searchFilter}&rdquo;.</p>
          <button
            type="button"
            onClick={() => setSearchFilter("")}
            className="mt-1.5 font-semibold text-blue-700 hover:underline"
          >
            Clear search filter
          </button>
        </div>
      ) : (
        /* Direct Render: No fixed height, no inner scroll container */
        <div ref={containerRef} className="relative w-full">
          <svg
            ref={svgRef}
            width={width}
            height={height}
            role="img"
            aria-label={`Horizontal comparative bar chart of ${unitMeta.label}`}
            className="overflow-visible"
          />

          {hovered && (
            <div
              className="pointer-events-none absolute z-20 w-64 rounded-lg border border-slate-200 bg-white/95 p-2.5 text-xs shadow-lg"
              style={{
                left: Math.min(width - 270, Math.max(8, hovered.x + 12)),
                top: Math.max(8, hovered.y - 72),
              }}
            >
              <div className="font-semibold text-slate-900">{hovered.item.label}</div>
              <div className="text-[11px] text-slate-500">{hovered.item.periodDescription}</div>
              <div className="mt-1 font-mono text-sm font-semibold text-blue-700">
                {formatMetricValue(hovered.item.value, unitMeta)}
              </div>
              <div className="mt-1 space-y-0.5 text-[11px] text-slate-600">
                {hovered.item.missingMonths > 0 && (
                  <div className="text-red-700">
                    Missing months excluded: {hovered.item.missingMonths}
                  </div>
                )}
                {hovered.item.flaggedCount > 0 && (
                  <div className="text-amber-800">
                    Quality warnings: {hovered.item.flaggedCount}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Footer Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
        <span>
          {displayItems.length === items.length
            ? `Showing all ${items.length} ${entityNoun}. Click any bar to highlight its details in the table below.`
            : `Showing ${displayItems.length} of ${items.length} ${entityNoun}. Click any bar to highlight its details in the table below.`}
        </span>
        <span className="text-slate-500">{aggregationNote}</span>
      </div>
    </div>
  );
}
