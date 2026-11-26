"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as d3 from "d3";
import type { ComparativeBarItem, MeasureUnitMeta } from "@/lib/types/data";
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
}

/**
 * Pure D3.js Horizontal Comparative Bar Chart:
 * - Uses d3.scaleBand x d3.scaleLinear with aligned baseline (diverging at 0 for PCH_PRE).
 * - Renders suppressed/missing entries explicitly as labeled gaps rather than zero bars.
 */
export function D3ComparativeBarChart({
  items,
  unitMeta,
  aggregationNote,
  selectedGeoCode,
  onSelectGeo,
}: D3ComparativeBarChartProps) {
  const { ref: containerRef, width } = useContainerWidth<HTMLDivElement>(820);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hovered, setHovered] = useState<{ item: ComparativeBarItem; x: number; y: number } | null>(
    null
  );

  const displayItems = useMemo(() => items.slice(0, 24), [items]);
  // On mobile (< 480 px) shrink the left label area; labels truncate shorter.
  const isMobile = width < 480;
  const margin = useMemo(
    () =>
      isMobile
        ? { top: 16, right: 72, bottom: 44, left: 140 }
        : { top: 16, right: 108, bottom: 44, left: 215 },
    [isMobile]
  );
  const height = Math.max(220, displayItems.length * 30 + margin.top + margin.bottom);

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

    const vals = displayItems.map((d) => d.value).filter((v): v is number => v !== null);
    const xMin = vals.length > 0 ? Math.min(0, ...vals) : 0;
    let xMax = vals.length > 0 ? Math.max(0, ...vals) : 100;
    if (xMin === xMax) xMax = xMin + 10;

    const xScale = d3.scaleLinear().domain([xMin, xMax]).nice(5).range([0, innerW]);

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
  }, [displayItems, width, height, isMobile, margin, unitMeta, selectedGeoCode, onSelectGeo, containerRef]);

  if (displayItems.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-sm text-slate-600">
        No comparative bars match the active filters.
      </div>
    );
  }

  return (
    <div className="space-y-2">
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

      <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
        <span>
          {displayItems.length === items.length
            ? `Showing all ${items.length} places. Click any bar to highlight its details in the table below.`
            : `Showing top ${displayItems.length} of ${items.length} places. Click any bar to highlight its details in the table below.`}
        </span>
        <span className="text-slate-500">{aggregationNote}</span>
      </div>
    </div>
  );
}
