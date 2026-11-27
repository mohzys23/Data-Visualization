import { z } from "zod";
import { getMeasureUnitMeta } from "@/lib/pipeline/mapping";
import type {
  AggregationDisclosure,
  BreakdownBarGroup,
  CanonicalObservation,
  ChartLineSeries,
  ComparativeBarItem,
  ExplorerQuery,
  ExplorerQueryResponse,
  FilteredSummaryStats,
  LineSeriesPoint,
  MeasureUnitMeta,
  VisualizationRecommendation,
} from "@/lib/types/data";

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export const ExplorerQuerySchema = z.object({
  datasetId: z.string().optional(),
  countries: z.array(z.string()).default([]),
  nutsLevel: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]).default(2),
  regions: z.array(z.string()).default([]),
  years: z.array(z.number().int().min(1900).max(2100)).default([]),
  months: z.array(z.string()).default([]),
  unit: z.string().min(1).default("NR"),
  cResid: z.string().min(1).default("TOTAL"),
  comparisonMode: z.enum(["places", "residence", "years"]).default("places"),
  includeEstimated: z.boolean().default(true),
  includeLowReliability: z.boolean().default(true),
  includeConfidential: z.boolean().default(true),
  includeLegacyNuts: z.boolean().default(true),
  search: z.string().optional(),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(200).default(25),
  sortBy: z.enum(["periodKey", "geoCode", "value", "countryCode"]).default("periodKey"),
  sortDir: z.enum(["asc", "desc"]).default("asc"),
  chartLimit: z.union([z.number().int().min(1), z.literal("all")]).optional(),
  tableSearch: z.string().optional(),
});

export function filterObservations(
  observations: CanonicalObservation[],
  query: ExplorerQuery
): CanonicalObservation[] {
  const countrySet = query.countries.length > 0 ? new Set(query.countries) : null;
  const regionSet = query.regions.length > 0 ? new Set(query.regions) : null;
  const yearSet = query.years.length > 0 ? new Set(query.years) : null;
  const monthSet = query.months.length > 0 ? new Set(query.months) : null;
  const searchLower = query.search?.trim().toLowerCase() ?? "";

  const allowResidence = (obsResid: string | undefined) => {
    if (!obsResid) return true;
    if (query.comparisonMode === "residence" || query.cResid === "ALL_PARTS") {
      return obsResid === "DOM" || obsResid === "FOR";
    }
    return obsResid === query.cResid;
  };

  return observations.filter((obs) => {
    if (obs.unitCode !== query.unit) return false;
    if (!allowResidence(obs.categories.c_resid)) return false;

    if (regionSet) {
      if (!regionSet.has(obs.geoCode)) return false;
    } else {
      if (obs.nutsLevel !== query.nutsLevel) return false;
      if (countrySet && (!obs.countryCode || !countrySet.has(obs.countryCode))) return false;
    }

    if (yearSet && !yearSet.has(obs.year)) return false;
    if (monthSet && !monthSet.has(obs.monthCode)) return false;

    if (!query.includeLegacyNuts && obs.geoMatchStatus === "matched_2021_legacy") return false;
    if (!query.includeEstimated && obs.obsFlag === "e") return false;
    if (!query.includeLowReliability && obs.obsFlag === "u") return false;
    if (!query.includeConfidential && obs.confStatus === "C") return false;

    if (searchLower) {
      const hay =
        `${obs.geoCode} ${obs.geoLabel} ${obs.countryName ?? ""} ${obs.periodKey} ${obs.monthLabel}`.toLowerCase();
      if (!hay.includes(searchLower)) return false;
    }

    return true;
  });
}

export function computeFilteredSummary(
  filtered: CanonicalObservation[],
  unitMeta: MeasureUnitMeta
): FilteredSummaryStats {
  let observedRows = 0;
  let missingRows = 0;
  let confidentialRows = 0;
  let estimatedRows = 0;
  let lowReliabilityRows = 0;
  let trueZeroRows = 0;
  let min: number | null = null;
  let max: number | null = null;
  let sum = 0;

  const geos = new Set<string>();
  const periods = new Set<string>();
  let sawAnnual = false;
  let sawMonthly = false;

  for (const obs of filtered) {
    geos.add(obs.geoCode);
    periods.add(obs.periodKey);
    if (obs.isAnnualTotal) sawAnnual = true;
    else sawMonthly = true;

    if (obs.confStatus === "C") confidentialRows++;
    if (obs.obsFlag === "e") estimatedRows++;
    if (obs.obsFlag === "u") lowReliabilityRows++;

    if (obs.value === null) {
      missingRows++;
    } else {
      observedRows++;
      if (obs.isTrueZero) trueZeroRows++;
      if (min === null || obs.value < min) min = obs.value;
      if (max === null || obs.value > max) max = obs.value;
      sum += obs.value;
    }
  }

  const hasAnnualAndMonthlyMix = sawAnnual && sawMonthly;

  return {
    totalMatchingRows: filtered.length,
    observedRows,
    missingRows,
    confidentialRows,
    estimatedRows,
    lowReliabilityRows,
    trueZeroRows,
    min,
    max,
    mean: observedRows > 0 ? sum / observedRows : null,
    sumIfAdditive:
      unitMeta.isAdditiveAcrossPlaces && !hasAnnualAndMonthlyMix && observedRows > 0 ? sum : null,
    distinctGeoCount: geos.size,
    distinctPeriodCount: periods.size,
  };
}

export function buildMonthlyLineChartData(
  filtered: CanonicalObservation[],
  query: ExplorerQuery
): ExplorerQueryResponse["lineChart"] {
  const monthlyRows = filtered.filter((o) => !o.isAnnualTotal && o.monthNumber !== null);
  if (monthlyRows.length === 0) {
    return { periods: [], series: [] };
  }

  const periodMap = new Map<
    string,
    { periodKey: string; year: number; monthNumber: number; label: string }
  >();
  for (const obs of monthlyRows) {
    if (!periodMap.has(obs.periodKey) && obs.monthNumber !== null) {
      periodMap.set(obs.periodKey, {
        periodKey: obs.periodKey,
        year: obs.year,
        monthNumber: obs.monthNumber,
        label: `${SHORT_MONTHS[obs.monthNumber - 1] ?? obs.monthCode} ${obs.year}`,
      });
    }
  }
  const periods = Array.from(periodMap.values()).sort((a, b) =>
    a.periodKey.localeCompare(b.periodKey)
  );

  const seriesBuckets = new Map<
    string,
    {
      seriesId: string;
      label: string;
      geoCode: string;
      countryCode: string | null;
      nutsLevel: CanonicalObservation["nutsLevel"];
      geoMatchStatus: CanonicalObservation["geoMatchStatus"];
      categoryCode: string;
      byPeriod: Map<string, CanonicalObservation>;
    }
  >();

  for (const obs of monthlyRows) {
    const residCode = obs.categories.c_resid ?? "TOTAL";
    const residLabel = obs.categoryLabels.c_resid ?? residCode;
    const isResidMode = query.comparisonMode === "residence" || query.cResid === "ALL_PARTS";
    const seriesId = isResidMode ? `${obs.geoCode}::${residCode}` : obs.geoCode;
    const label = isResidMode
      ? `${obs.geoLabel} (${obs.geoCode}) — ${residLabel}`
      : `${obs.geoLabel} (${obs.geoCode})`;

    let bucket = seriesBuckets.get(seriesId);
    if (!bucket) {
      bucket = {
        seriesId,
        label,
        geoCode: obs.geoCode,
        countryCode: obs.countryCode,
        nutsLevel: obs.nutsLevel,
        geoMatchStatus: obs.geoMatchStatus,
        categoryCode: residCode,
        byPeriod: new Map<string, CanonicalObservation>(),
      };
      seriesBuckets.set(seriesId, bucket);
    }
    bucket.byPeriod.set(obs.periodKey, obs);
  }

  const series: ChartLineSeries[] = Array.from(seriesBuckets.values())
    .map((bucket) => {
      let observedCount = 0;
      let missingCount = 0;
      let trueZeroCount = 0;
      let flaggedCount = 0;

      const points: LineSeriesPoint[] = periods.map((p) => {
        const hit = bucket.byPeriod.get(p.periodKey);
        if (!hit) {
          missingCount++;
          return {
            periodKey: p.periodKey,
            year: p.year,
            monthNumber: p.monthNumber,
            monthCode: `M${String(p.monthNumber).padStart(2, "0")}`,
            label: p.label,
            value: null,
            isTrueZero: false,
            obsFlag: null,
            obsFlagLabel: null,
            confStatus: null,
            confStatusLabel: null,
            geoCode: bucket.geoCode,
            categoryCode: bucket.categoryCode,
          };
        }
        if (hit.value === null) {
          missingCount++;
        } else {
          observedCount++;
          if (hit.isTrueZero) trueZeroCount++;
        }
        if (hit.obsFlag || hit.confStatus) flaggedCount++;

        return {
          periodKey: p.periodKey,
          year: hit.year,
          monthNumber: p.monthNumber,
          monthCode: hit.monthCode,
          label: p.label,
          value: hit.value,
          isTrueZero: hit.isTrueZero,
          obsFlag: hit.obsFlag,
          obsFlagLabel: hit.obsFlagLabel,
          confStatus: hit.confStatus,
          confStatusLabel: hit.confStatusLabel,
          geoCode: hit.geoCode,
          categoryCode: bucket.categoryCode,
        };
      });

      return {
        seriesId: bucket.seriesId,
        label: bucket.label,
        geoCode: bucket.geoCode,
        countryCode: bucket.countryCode,
        nutsLevel: bucket.nutsLevel,
        geoMatchStatus: bucket.geoMatchStatus,
        categoryCode: bucket.categoryCode,
        points,
        observedCount,
        missingCount,
        trueZeroCount,
        flaggedCount,
      };
    })
    .sort((a, b) => a.seriesId.localeCompare(b.seriesId));

  return { periods, series };
}

export function buildComparativeBarChartData(
  filtered: CanonicalObservation[],
  query: ExplorerQuery,
  unitMeta: MeasureUnitMeta
): ExplorerQueryResponse["barChart"] {
  const onlyAnnual = filtered.length > 0 && filtered.every((o) => o.isAnnualTotal);
  const workingRows = onlyAnnual ? filtered : filtered.filter((o) => !o.isAnnualTotal);

  if (workingRows.length === 0) {
    return { items: [], aggregationNote: "No matching rows for comparative bars." };
  }

  const groupByYear = query.comparisonMode === "years";
  const buckets = new Map<string, CanonicalObservation[]>();
  for (const obs of workingRows) {
    const key = groupByYear ? `${obs.geoCode}::${obs.year}` : obs.geoCode;
    const list = buckets.get(key) ?? [];
    list.push(obs);
    buckets.set(key, list);
  }

  const useSum = !onlyAnnual && unitMeta.isAdditiveAcrossMonths;
  const distinctPeriods = new Set(workingRows.map((o) => o.periodKey));
  const distinctYears = Array.from(new Set(workingRows.map((o) => o.year))).sort((a, b) => a - b);
  const isSinglePeriod = distinctPeriods.size === 1;

  const aggregationNote = onlyAnnual
    ? distinctYears.length === 1
      ? `Official annual total for ${distinctYears[0]} (${unitMeta.shortLabel}) directly from Eurostat.`
      : `Average across ${distinctYears.length} selected years (${distinctYears.join(", ")}) in ${unitMeta.shortLabel}.`
    : isSinglePeriod
      ? `Single month value (${Array.from(distinctPeriods)[0]}) in ${unitMeta.shortLabel}.`
      : useSum
        ? `Total across ${distinctPeriods.size} selected month(s) in ${unitMeta.shortLabel}. Missing months are left blank rather than counted as zero.`
        : `Average across ${distinctPeriods.size} selected month(s) in ${unitMeta.shortLabel}.`;

  const items: ComparativeBarItem[] = Array.from(buckets.entries())
    .map(([key, rows]) => {
      const sample = rows[0]!;
      let observedMonths = 0;
      let missingMonths = 0;
      let flaggedCount = 0;
      let confidentialCount = 0;
      let sum = 0;
      let allTrueZero = true;

      for (const r of rows) {
        if (r.obsFlag) flaggedCount++;
        if (r.confStatus === "C") confidentialCount++;
        if (r.value === null) {
          missingMonths++;
        } else {
          observedMonths++;
          sum += r.value;
          if (!r.isTrueZero) allTrueZero = false;
        }
      }

      const value =
        observedMonths === 0 ? null : useSum || isSinglePeriod ? sum : sum / observedMonths;
      const yearsSpan = Array.from(new Set(rows.map((r) => r.year))).sort((a, b) => a - b);
      const label = groupByYear
        ? `${sample.geoLabel} (${sample.year})`
        : `${sample.geoLabel} (${sample.geoCode})`;

      return {
        key,
        label,
        geoCode: sample.geoCode,
        countryCode: sample.countryCode,
        geoMatchStatus: sample.geoMatchStatus,
        value,
        isTrueZero: observedMonths > 0 && allTrueZero && value === 0,
        observedMonths,
        missingMonths,
        flaggedCount,
        confidentialCount,
        periodDescription: onlyAnnual
          ? yearsSpan.length === 1
            ? `${yearsSpan[0]}`
            : `${yearsSpan[0]}–${yearsSpan[yearsSpan.length - 1]}`
          : yearsSpan.length === 1
            ? `${yearsSpan[0]} (${observedMonths} month${observedMonths === 1 ? "" : "s"})`
            : `${yearsSpan[0]}–${yearsSpan[yearsSpan.length - 1]} (${observedMonths} months)`,
      };
    })
    .sort((a, b) => {
      if (groupByYear) return a.key.localeCompare(b.key);
      return (b.value ?? -Infinity) - (a.value ?? -Infinity);
    });

  return { items, aggregationNote };
}

export function buildBreakdownBarChartData(
  allObservationsForGeoAndTime: CanonicalObservation[],
  query: ExplorerQuery,
  unitMeta: MeasureUnitMeta
): ExplorerQueryResponse["breakdownChart"] {
  const onlyAnnual =
    allObservationsForGeoAndTime.length > 0 &&
    allObservationsForGeoAndTime.every((o) => o.isAnnualTotal);
  const working = onlyAnnual
    ? allObservationsForGeoAndTime
    : allObservationsForGeoAndTime.filter((o) => !o.isAnnualTotal);

  const byYears = query.comparisonMode === "years";
  const breakdownDimension = byYears ? "year" : "c_resid";
  const breakdownLabel = byYears ? "Year" : "Guest Residence (Domestic vs. Foreign)";
  const useSum = !onlyAnnual && unitMeta.isAdditiveAcrossMonths;

  let partEntries: Array<{ key: string; label: string }> = [];
  if (byYears) {
    const years = Array.from(new Set(working.map((o) => o.year))).sort((a, b) => a - b);
    partEntries = years.map((y) => ({ key: String(y), label: String(y) }));
  } else {
    partEntries = [
      { key: "DOM", label: "Domestic country" },
      { key: "FOR", label: "Foreign country" },
    ];
  }

  const byGeo = new Map<string, CanonicalObservation[]>();
  for (const obs of working) {
    if (!byYears) {
      const rCode = obs.categories.c_resid;
      if (rCode !== "DOM" && rCode !== "FOR") continue;
    }
    const list = byGeo.get(obs.geoCode) ?? [];
    list.push(obs);
    byGeo.set(obs.geoCode, list);
  }

  const groups: BreakdownBarGroup[] = Array.from(byGeo.entries())
    .map(([geoCode, rows]) => {
      const sample = rows[0]!;
      const segments = partEntries.map((part) => {
        const partRows = rows.filter((r) =>
          byYears ? String(r.year) === part.key : r.categories.c_resid === part.key
        );
        let obsCount = 0;
        let missCount = 0;
        let flagCount = 0;
        let sum = 0;
        let allZero = true;
        for (const pr of partRows) {
          if (pr.obsFlag || pr.confStatus) flagCount++;
          if (pr.value === null) {
            missCount++;
          } else {
            obsCount++;
            sum += pr.value;
            if (!pr.isTrueZero) allZero = false;
          }
        }
        const val = obsCount === 0 ? null : useSum ? sum : sum / obsCount;
        return {
          partKey: part.key,
          partLabel: part.label,
          value: val,
          isTrueZero: obsCount > 0 && allZero && val === 0,
          missingCount: missCount,
          flaggedCount: flagCount,
        };
      });

      const validVals = segments.map((s) => s.value).filter((v): v is number => v !== null);
      const totalValue =
        validVals.length > 0 && !byYears && unitMeta.isAdditiveAcrossParts
          ? validVals.reduce((a, b) => a + b, 0)
          : validVals.length > 0
            ? Math.max(...validVals)
            : null;

      return {
        groupKey: geoCode,
        groupLabel: `${sample.geoLabel} (${geoCode})`,
        geoCode,
        countryCode: sample.countryCode,
        segments,
        totalValue,
      };
    })
    .sort((a, b) => (b.totalValue ?? -Infinity) - (a.totalValue ?? -Infinity));

  let canStack = true;
  let stackDisabledReason: string | null = null;
  if (byYears) {
    canStack = false;
    stackDisabledReason =
      "Stacking separate years on top of each other hides year-over-year comparison. Use Grouped Bars or Line Chart for multi-year comparison.";
  } else if (!unitMeta.isAdditiveAcrossParts) {
    canStack = false;
    stackDisabledReason = `Stacked bars are disabled for "${unitMeta.label}" (${unitMeta.code}) because percentages, densities, and rates are not additive parts of a whole. Switch Measure to "Number (NR)" to stack Domestic + Foreign nights.`;
  }

  const aggregationNote = byYears
    ? `Grouped by year per region (${useSum ? "sum of selected months" : "mean of selected months"} in ${unitMeta.shortLabel}).`
    : `Splits each region into mutually exclusive Domestic (DOM) vs. Foreign (FOR) guest nights (${useSum ? "sum of selected months" : "mean of selected months"} in ${unitMeta.shortLabel}).`;

  return {
    breakdownDimension,
    breakdownLabel,
    partLabels: partEntries,
    groups,
    canStack,
    stackDisabledReason,
    aggregationNote,
  };
}

export function evaluateVisualizationSuitability(
  lineChart: ExplorerQueryResponse["lineChart"],
  barChart: ExplorerQueryResponse["barChart"],
  breakdownChart: ExplorerQueryResponse["breakdownChart"],
  unitMeta: MeasureUnitMeta
): VisualizationRecommendation[] {
  const hasMonthlyTrend = lineChart.periods.length >= 2 && lineChart.series.length >= 1;
  const hasBars = barChart.items.length >= 1;
  const hasGrouped =
    breakdownChart.groups.length >= 1 && breakdownChart.partLabels.length >= 2;

  return [
    {
      idiom: "line",
      label: "Monthly Line Chart",
      status: hasMonthlyTrend ? "recommended" : "disabled",
      reason: hasMonthlyTrend
        ? `Best for ordered monthly trends & seasonality across ${lineChart.periods.length} months and ${lineChart.series.length} series (honest null gaps).`
        : "Requires at least 2 monthly periods (M01–M12). Currently only annual TOTAL or a single month is selected.",
      taskSupported: "{discover, trends} & {compare, trajectories}",
    },
    {
      idiom: "bar",
      label: "Comparative Bar Chart",
      status: !hasBars ? "disabled" : !hasMonthlyTrend ? "recommended" : "available",
      reason: hasBars
        ? `Compares ${barChart.items.length} region/period bars using aligned length on a common baseline${unitMeta.scaleType === "interval" ? " (diverging at 0%)" : ""}.`
        : "No matching regions or periods available for bar comparison.",
      taskSupported: "{compare, values across places or periods}",
    },
    {
      idiom: "grouped-bar",
      label: "Grouped Bar Chart",
      status: hasGrouped ? "available" : "disabled",
      reason: hasGrouped
        ? `Compares ${breakdownChart.breakdownLabel} side-by-side across ${breakdownChart.groups.length} regions.`
        : "Select at least 2 breakdown categories (Domestic vs. Foreign, or 2+ years in Year comparison mode).",
      taskSupported: "{compare, categorical breakdowns}",
    },
    {
      idiom: "stacked-bar",
      label: "Stacked Bar Chart",
      status: hasGrouped && breakdownChart.canStack ? "available" : "disabled",
      reason:
        hasGrouped && breakdownChart.canStack
          ? "Shows part-to-whole composition of additive Domestic + Foreign tourist nights (NR)."
          : breakdownChart.stackDisabledReason ??
            "Requires additive counts (NR) and at least 2 mutually exclusive categories.",
      taskSupported: "{compare, part-to-whole totals}",
    },
    {
      idiom: "map",
      label: "Choropleth Map (Deferred)",
      status: "disabled",
      reason:
        "Disabled in Version 1: GISCO NUTS 2024 + NUTS 2021 polygon boundaries are not bundled yet, and mixing NUTS 2021/2024 codes without version-matched geometry would be spatially misleading.",
      taskSupported: "{compare, spatial distribution} (future extension)",
    },
    {
      idiom: "table",
      label: "Data Table",
      status: "available",
      reason:
        "Inspect exact individual canonical observations, raw flags, confidentiality codes, and NUTS match metadata.",
      taskSupported: "{lookup, individual values}",
    },
  ];
}

export function executeExplorerQuery(
  allObservations: CanonicalObservation[],
  rawQuery: ExplorerQuery
): ExplorerQueryResponse {
  const unitMeta = getMeasureUnitMeta(rawQuery.unit);
  const filtered = filterObservations(allObservations, rawQuery);
  const summary = computeFilteredSummary(filtered, unitMeta);

  const breakdownInput =
    rawQuery.comparisonMode === "years"
      ? filtered
      : filterObservations(allObservations, {
          ...rawQuery,
          cResid: "ALL_PARTS",
        });

  const lineChart = buildMonthlyLineChartData(filtered, rawQuery);
  const barChart = buildComparativeBarChartData(filtered, rawQuery, unitMeta);
  const breakdownChart = buildBreakdownBarChartData(breakdownInput, rawQuery, unitMeta);
  const recommendations = evaluateVisualizationSuitability(
    lineChart,
    barChart,
    breakdownChart,
    unitMeta
  );

  const warnings: string[] = [];
  const selectedGeos = new Set(filtered.map((o) => o.geoCode));
  const selectedYears = new Set(filtered.map((o) => o.year));
  if (
    selectedYears.has(2023) &&
    (selectedGeos.has("NL31") || selectedGeos.has("NL33")) &&
    (selectedGeos.has("NL35") || selectedGeos.has("NL36"))
  ) {
    warnings.push(
      "Boundary overlap detected: your selection includes both legacy NUTS 2021 (NL31/NL33) and NUTS 2024 (NL35/NL36) Netherlands codes in 2023. Avoid summing all selected regions for 2023."
    );
  }
  if (rawQuery.nutsLevel === 3 && rawQuery.years.some((y) => y < 2024)) {
    warnings.push(
      "NUTS 3 data in Eurostat tour_occ_nin2m starts in 2024 and covers 19 of 35 countries; years 2020–2023 have no NUTS 3 observations."
    );
  }
  if (summary.confidentialRows > 0) {
    warnings.push(
      `${summary.confidentialRows.toLocaleString("en-US")} matching observation(s) are suppressed as confidential (CONF_STATUS = C) and rendered as gaps rather than zero.`
    );
  }
  if (rawQuery.unit === "PCH_PRE" && summary.max !== null && summary.max > 1000) {
    warnings.push(
      `Extreme percentage-change outlier detected (max ${summary.max.toLocaleString("en-US")}%) — likely a post-2020 COVID-19 low-base rebound.`
    );
  }
  if (lineChart.series.length > 10) {
    warnings.push(
      `${lineChart.series.length} lines are currently visible. Comparing more than 8–10 lines makes the chart hard to read — choose fewer places or switch to the Bar Chart for easier comparison.`
    );
  }

  const aggregation: AggregationDisclosure =
    rawQuery.months.length === 1 && rawQuery.months[0] === "TOTAL"
      ? {
          method: "annual_total_row",
          label:
            rawQuery.years.length > 1
              ? `Annual Total (${rawQuery.years.join(", ")})`
              : "Official Annual Total",
          explanation:
            rawQuery.years.length > 1
              ? `Displaying Eurostat's published annual numbers across ${rawQuery.years.length} selected years.`
              : "Displaying Eurostat's official annual total numbers directly.",
          isAdditiveUnit: unitMeta.isAdditiveAcrossPlaces,
        }
      : {
          method: "direct_observation",
          label: "Monthly Values",
          explanation: `Monthly line points show exact ${unitMeta.shortLabel} values for each place and month. Comparative bars show the ${unitMeta.isAdditiveAcrossMonths ? "total sum" : "average"} across selected months.`,
          isAdditiveUnit: unitMeta.isAdditiveAcrossPlaces,
        };

  const sortDirMul = rawQuery.sortDir === "desc" ? -1 : 1;
  const sorted = [...filtered].sort((a, b) => {
    switch (rawQuery.sortBy) {
      case "geoCode":
        return a.geoCode.localeCompare(b.geoCode) * sortDirMul;
      case "countryCode":
        return (a.countryCode ?? "").localeCompare(b.countryCode ?? "") * sortDirMul;
      case "value": {
        const av = a.value ?? (rawQuery.sortDir === "desc" ? -Infinity : Infinity);
        const bv = b.value ?? (rawQuery.sortDir === "desc" ? -Infinity : Infinity);
        return (av - bv) * sortDirMul;
      }
      case "periodKey":
      default: {
        const periodCmp = a.periodKey.localeCompare(b.periodKey);
        if (periodCmp !== 0) return periodCmp * sortDirMul;
        // Within the same period, rank destinations by volume descending so table matches chart ranking
        const av = a.value ?? -Infinity;
        const bv = b.value ?? -Infinity;
        if (bv !== av) return bv - av;
        return a.geoCode.localeCompare(b.geoCode);
      }
    }
  });

  const pageSize = rawQuery.pageSize ?? 25;
  // If chartLimit is specified and not "all", filter table rows to only the top N places by volume
  let tableFiltered = sorted;
  if (rawQuery.chartLimit && rawQuery.chartLimit !== "all") {
    const limitNum = typeof rawQuery.chartLimit === "number" ? rawQuery.chartLimit : 20;
    const topGeoCodes = new Set(barChart.items.slice(0, limitNum).map((it) => it.geoCode));
    tableFiltered = sorted.filter((r) => topGeoCodes.has(r.geoCode));
  }
  // Optional in-table search or period filter (e.g. "2021-06" or "Canarias") without collapsing charts
  if (rawQuery.tableSearch && rawQuery.tableSearch.trim()) {
    const s = rawQuery.tableSearch.toLowerCase().trim();
    tableFiltered = tableFiltered.filter((r) => {
      const hay =
        `${r.geoCode} ${r.geoLabel} ${r.countryName ?? ""} ${r.periodKey} ${r.monthLabel}`.toLowerCase();
      return hay.includes(s);
    });
  }
  const totalPages = Math.max(1, Math.ceil(tableFiltered.length / pageSize));
  const page = Math.min(Math.max(1, rawQuery.page ?? 1), totalPages);
  const start = (page - 1) * pageSize;
  const pageRows = tableFiltered.slice(start, start + pageSize);

  return {
    query: { ...rawQuery, page, pageSize },
    unitMeta,
    summary,
    aggregation,
    warnings,
    recommendations,
    lineChart,
    barChart,
    breakdownChart,
    table: {
      rows: pageRows,
      totalRows: tableFiltered.length,
      page,
      pageSize,
      totalPages,
    },
  };
}
