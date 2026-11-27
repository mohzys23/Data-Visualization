"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as d3 from "d3";
import type { BreakdownBarGroup, MeasureUnitMeta } from "@/lib/types/data";
import { SelectDropdown, type DropdownOption } from "@/components/ui/SelectDropdown";
import {
  formatCompactAxisTick,
  formatMetricValue,
  getSeriesColor,
  useContainerWidth,
} from "./chartUtils";

interface D3BreakdownBarChartProps {
  mode: "grouped" | "stacked";
  groups: BreakdownBarGroup[];
  partLabels: Array<{ key: string; label: string }>;
  unitMeta: MeasureUnitMeta;
  aggregationNote: string;
  selectedGeoCode: string | null;
  onSelectGeo: (geoCode: string, groupLabel: string, value: number | null) => void;
  viewLimit?: number | "all";
  onViewLimitChange?: (limit: number | "all") => void;
}

/**
 * Pure D3.js Grouped or Stacked Bar Chart.
 * - Grouped mode uses nested d3.scaleBand().
 * - Stacked mode uses d3.stack() and is algorithmically gated upstream to strictly additive NR counts.
 */
export function D3BreakdownBarChart({
  mode,
  groups,
  partLabels,
  unitMeta,
  aggregationNote,
  selectedGeoCode,
  onSelectGeo,
  viewLimit: externalViewLimit,
  onViewLimitChange,
}: D3BreakdownBarChartProps) {
  const { ref: containerRef, width } = useContainerWidth<HTMLDivElement>(820);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hovered, setHovered] = useState<{
    groupLabel: string;
    partLabel: string;
    value: number | null;
    missingCount: number;
    x: number;
    y: number;
  } | null>(null);
  const [internalViewLimit, setInternalViewLimit] = useState<number | "all">(() =>
    groups.length > 20 ? 20 : "all"
  );
  const viewLimit = externalViewLimit ?? internalViewLimit;
  const setViewLimit = (limit: number | "all") => {
    setInternalViewLimit(limit);
    onViewLimitChange?.(limit);
  };

  const displayGroups = useMemo(() => {
    if (viewLimit === "all") return groups;
    return groups.slice(0, viewLimit);
  }, [groups, viewLimit]);

  const limitOptions = useMemo<DropdownOption[]>(() => {
    const opts: DropdownOption[] = [];
    if (groups.length > 10) opts.push({ value: "10", label: "Top 10" });
    if (groups.length > 20) opts.push({ value: "20", label: "Top 20" });
    if (groups.length > 50) opts.push({ value: "50", label: "Top 50" });
    if (groups.length > 100) opts.push({ value: "100", label: "Top 100" });
    opts.push({ value: "all", label: `All (${groups.length})` });
    return opts;
  }, [groups.length]);

  const isWide = displayGroups.length > 20;
  const svgWidth = isWide
    ? Math.max(width, displayGroups.length * 48 + 100)
    : width;

  const height = 390;
  const margin = useMemo(() => ({ top: 20, right: 24, bottom: 88, left: 78 }), []);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const svg = d3.select(svgEl);
    svg.selectAll("*").remove();

    if (displayGroups.length === 0 || partLabels.length < 2) return;

    const innerW = Math.max(240, svgWidth - margin.left - margin.right);
    const innerH = Math.max(160, height - margin.top - margin.bottom);
    const g = svg.append("g").attr("transform", `translate(${margin.left},${margin.top})`);

    const x0 = d3
      .scaleBand()
      .domain(displayGroups.map((r) => r.groupKey))
      .range([0, innerW])
      .paddingInner(0.22)
      .paddingOuter(0.08);

    const partKeys = partLabels.map((p) => p.key);
    const colorMap = new Map(partLabels.map((p, idx) => [p.key, getSeriesColor(idx)]));
    const labelMap = new Map(partLabels.map((p) => [p.key, p.label]));

    let yMin = 0;
    let yMax = 10;

    if (mode === "stacked") {
      yMax =
        d3.max(displayGroups, (grp) =>
          grp.segments.reduce((acc, seg) => acc + Math.max(0, seg.value ?? 0), 0)
        ) ?? 10;
    } else {
      const vals: number[] = [];
      for (const grp of displayGroups) {
        for (const seg of grp.segments) {
          if (seg.value !== null) vals.push(seg.value);
        }
      }
      yMin = vals.length > 0 ? Math.min(0, ...vals) : 0;
      yMax = vals.length > 0 ? Math.max(0, ...vals) : 10;
    }
    if (yMin === yMax) yMax = yMin + 10;

    const yScale = d3.scaleLinear().domain([yMin, yMax]).nice(6).range([innerH, 0]);

    // Gridlines
    g.append("g")
      .selectAll("line")
      .data(yScale.ticks(6))
      .join("line")
      .attr("x1", 0)
      .attr("x2", innerW)
      .attr("y1", (d) => yScale(d))
      .attr("y2", (d) => yScale(d))
      .attr("stroke", (d) => (d === 0 ? "#475569" : "#e2e8f0"))
      .attr("stroke-dasharray", (d) => (d === 0 ? "none" : "3,3"));

    const xLabelMap = new Map(
      displayGroups.map((grp) => [
        grp.groupKey,
        grp.groupLabel.length > 18 ? `${grp.groupLabel.slice(0, 17)}…` : grp.groupLabel,
      ])
    );

    g.append("g")
      .attr("transform", `translate(0,${innerH})`)
      .call(d3.axisBottom(x0).tickFormat((k) => xLabelMap.get(k) ?? k))
      .call((axisG) => {
        axisG
          .selectAll("text")
          .attr("fill", "#334155")
          .attr("font-size", "10.5px")
          .attr("transform", "rotate(-28)")
          .attr("text-anchor", "end")
          .attr("dx", "-0.4em")
          .attr("dy", "0.35em");
        axisG.selectAll("path, line").attr("stroke", "#94a3b8");
      });

    g.append("g")
      .call(
        d3
          .axisLeft(yScale)
          .ticks(6)
          .tickFormat((d) => formatCompactAxisTick(d, unitMeta))
      )
      .call((axisG) => {
        axisG.selectAll("text").attr("fill", "#475569").attr("font-size", "11px");
        axisG.selectAll("path, line").attr("stroke", "#94a3b8");
      });

    g.append("text")
      .attr("transform", "rotate(-90)")
      .attr("x", -innerH / 2)
      .attr("y", -60)
      .attr("text-anchor", "middle")
      .attr("fill", "#334155")
      .attr("font-size", "11px")
      .attr("font-weight", "600")
      .text(`${unitMeta.label} (${unitMeta.unitSymbol})`);

    if (mode === "stacked") {
      const stackInput = displayGroups.map((grp) => {
        const obj: Record<string, number> = {};
        for (const seg of grp.segments) {
          obj[seg.partKey] = Math.max(0, seg.value ?? 0);
        }
        return obj;
      });

      const layers = d3.stack<Record<string, number>>().keys(partKeys)(stackInput);

      g.selectAll("g.stack-layer")
        .data(layers)
        .join("g")
        .attr("class", "stack-layer")
        .attr("fill", (layer) => colorMap.get(layer.key) ?? "#1d4ed8")
        .selectAll("rect")
        .data((layer) =>
          layer.map((pt, idx) => ({
            pt,
            partKey: layer.key,
            grp: displayGroups[idx]!,
          }))
        )
        .join("rect")
        .attr("x", (d) => x0(d.grp.groupKey) ?? 0)
        .attr("y", (d) => yScale(d.pt[1]))
        .attr("width", x0.bandwidth())
        .attr("height", (d) => Math.max(0, yScale(d.pt[0]) - yScale(d.pt[1])))
        .attr("opacity", (d) =>
          selectedGeoCode && selectedGeoCode !== d.grp.geoCode ? 0.4 : 0.92
        )
        .style("cursor", "pointer")
        .on("mousemove", (event: MouseEvent, d) => {
          const [mx, my] = d3.pointer(event, containerRef.current);
          const seg = d.grp.segments.find((s) => s.partKey === d.partKey);
          setHovered({
            groupLabel: d.grp.groupLabel,
            partLabel: labelMap.get(d.partKey) ?? d.partKey,
            value: seg?.value ?? null,
            missingCount: seg?.missingCount ?? 0,
            x: mx,
            y: my,
          });
        })
        .on("mouseleave", () => setHovered(null))
        .on("click", (_e: MouseEvent, d) =>
          onSelectGeo(d.grp.geoCode, d.grp.groupLabel, d.grp.totalValue)
        );
    } else {
      const x1 = d3.scaleBand().domain(partKeys).range([0, x0.bandwidth()]).padding(0.08);
      const zeroY = yScale(0);

      const groupG = g
        .selectAll("g.grp")
        .data(displayGroups)
        .join("g")
        .attr("transform", (d) => `translate(${x0(d.groupKey) ?? 0},0)`);

      groupG
        .selectAll("rect")
        .data((grp) => grp.segments.map((seg) => ({ grp, seg })))
        .join("rect")
        .attr("x", (d) => x1(d.seg.partKey) ?? 0)
        .attr("width", x1.bandwidth())
        .attr("y", (d) =>
          d.seg.value === null ? zeroY : d.seg.value >= 0 ? yScale(d.seg.value) : zeroY
        )
        .attr("height", (d) =>
          d.seg.value === null ? 0 : Math.max(2, Math.abs(yScale(d.seg.value) - zeroY))
        )
        .attr("fill", (d) => colorMap.get(d.seg.partKey) ?? "#1d4ed8")
        .attr("rx", 2)
        .attr("opacity", (d) =>
          selectedGeoCode && selectedGeoCode !== d.grp.geoCode ? 0.4 : 0.92
        )
        .style("cursor", "pointer")
        .on("mousemove", (event: MouseEvent, d) => {
          const [mx, my] = d3.pointer(event, containerRef.current);
          setHovered({
            groupLabel: d.grp.groupLabel,
            partLabel: d.seg.partLabel,
            value: d.seg.value,
            missingCount: d.seg.missingCount,
            x: mx,
            y: my,
          });
        })
        .on("mouseleave", () => setHovered(null))
        .on("click", (_e: MouseEvent, d) =>
          onSelectGeo(d.grp.geoCode, d.grp.groupLabel, d.seg.value)
        );
    }
  }, [
    mode,
    displayGroups,
    partLabels,
    svgWidth,
    height,
    margin,
    unitMeta,
    selectedGeoCode,
    onSelectGeo,
    containerRef,
  ]);

  if (displayGroups.length === 0 || partLabels.length < 2) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-6 text-center text-sm text-slate-600">
        Select at least 2 breakdown categories (Domestic vs. Foreign, or 2+ years in Years comparison mode).
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          {partLabels.map((p, idx) => (
            <span key={p.key} className="inline-flex items-center gap-1.5 font-medium text-slate-700">
              <span
                className="h-3 w-3 rounded-xs"
                style={{ backgroundColor: getSeriesColor(idx) }}
              />
              {p.label} ({p.key})
            </span>
          ))}
        </div>

        {groups.length > 10 && (
          <div className="w-36">
            <SelectDropdown
              id="breakdown-limit-select"
              label="Show"
              value={String(viewLimit)}
              options={limitOptions}
              onChange={(val) => setViewLimit(val === "all" ? "all" : Number(val))}
            />
          </div>
        )}
      </div>

      <div ref={containerRef} className="relative w-full">
        <div className={isWide ? "w-full overflow-x-auto pb-2" : "w-full"}>
          <svg
            ref={svgRef}
            width={svgWidth}
            height={height}
            role="img"
            aria-label={`${mode === "stacked" ? "Stacked" : "Grouped"} D3 bar chart of ${unitMeta.label}`}
            className="overflow-visible"
          />
        </div>

        {hovered && (
          <div
            className="pointer-events-none absolute z-20 w-64 rounded-lg border border-slate-200 bg-white/95 p-2.5 text-xs shadow-lg"
            style={{
              left: Math.min(width - 270, Math.max(8, hovered.x + 12)),
              top: Math.max(8, hovered.y - 68),
            }}
          >
            <div className="font-semibold text-slate-900">{hovered.groupLabel}</div>
            <div className="text-[11px] text-slate-600">{hovered.partLabel}</div>
            <div className="mt-1 font-mono text-sm font-semibold text-blue-700">
              {formatMetricValue(hovered.value, unitMeta)}
            </div>
            {hovered.missingCount > 0 && (
              <div className="mt-0.5 text-[11px] text-red-700">
                Missing or withheld months excluded: {hovered.missingCount}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
        <span>
          {displayGroups.length === groups.length
            ? `Showing all ${groups.length} places.`
            : `Showing top ${displayGroups.length} of ${groups.length} places.`}{" "}
          {mode === "stacked"
            ? "Stacked bars show Domestic and Foreign visitors combined as parts of the total."
            : "Grouped bars show values side-by-side on a shared baseline for easy comparison."}
        </span>
        <span>{aggregationNote}</span>
      </div>
    </div>
  );
}
