"use client";

import { useEffect, useRef, useState } from "react";
import * as d3 from "d3";
import type { MeasureUnitMeta } from "@/lib/types/data";

/** Accessible high-contrast categorical palette (Okabe-Ito inspired). */
export const SERIES_PALETTE = [
  "#1d4ed8", // Cobalt Blue
  "#d97706", // Amber Ochre
  "#0f766e", // Deep Teal
  "#be123c", // Crimson Rose
  "#6d28d9", // Royal Violet
  "#0369a1", // Cerulean
  "#4d7c0f", // Olive Green
  "#b45309", // Burnt Sienna
  "#4338ca", // Indigo
  "#0e7490", // Cyan Slate
  "#a21caf", // Magenta
  "#475569", // Slate
];

export function getSeriesColor(index: number): string {
  return SERIES_PALETTE[index % SERIES_PALETTE.length] ?? "#1d4ed8";
}

export function formatMetricValue(value: number | null, unit: MeasureUnitMeta): string {
  if (value === null) return "Missing / Suppressed";
  if (unit.code === "NR") {
    return d3.format(",.0f")(value);
  }
  if (unit.code === "PC_TOT" || unit.code === "PCH_PRE") {
    const sign = unit.scaleType === "interval" && value > 0 ? "+" : "";
    return `${sign}${d3.format(",.2f")(value)}%`;
  }
  return d3.format(`,.${unit.decimals}f`)(value);
}

export function formatCompactAxisTick(value: d3.NumberValue, unit: MeasureUnitMeta): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  if (unit.code === "PC_TOT" || unit.code === "PCH_PRE") {
    return `${d3.format("~s")(n)}%`;
  }
  if (Math.abs(n) >= 1_000_000) {
    return d3.format(".2~s")(n).replace("G", "B");
  }
  if (Math.abs(n) >= 1_000) {
    return d3.format(".3~s")(n);
  }
  return d3.format("~g")(n);
}

export function periodKeyToUtcDate(periodKey: string): Date {
  const m = /^(\d{4})-(\d{2})$/.exec(periodKey);
  if (m && m[1] && m[2]) {
    return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1));
  }
  return new Date(Date.UTC(2020, 0, 1));
}

export function useContainerWidth<T extends HTMLElement>(fallbackWidth = 800) {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(fallbackWidth);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const update = () => {
      const next = Math.floor(el.getBoundingClientRect().width);
      if (next > 120) {
        setWidth((prev) => (Math.abs(prev - next) > 2 ? next : prev));
      }
    };
    update();

    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return { ref, width };
}
