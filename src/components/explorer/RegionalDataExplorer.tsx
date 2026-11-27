"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookOpen,
  ChevronDown,
  Database,
  Download,
  FileText,
  Globe2,
  GraduationCap,
  Image as ImageIcon,
  Info,
  Layers,
  LineChart,
  Loader2,
  Plus,
  Printer,
  RotateCcw,
  SlidersHorizontal,
  Table2,
  X,
} from "lucide-react";
import {
  D3MonthlyLineChart,
  type SelectedChartFocus,
} from "@/components/charts/D3MonthlyLineChart";
import { D3ComparativeBarChart } from "@/components/charts/D3ComparativeBarChart";
import { D3BreakdownBarChart } from "@/components/charts/D3BreakdownBarChart";
import { formatMetricValue } from "@/components/charts/chartUtils";
import { SearchableMultiSelect } from "@/components/explorer/SearchableMultiSelect";
import { DataQualityPanel } from "@/components/explorer/DataQualityPanel";
import { RecordsTable } from "@/components/explorer/RecordsTable";
import { StudyNotebook } from "@/components/explorer/StudyNotebook";
import { InfoVisGuidePanel } from "@/components/explorer/InfoVisGuidePanel";
import { CsvUploadDropzone } from "@/components/explorer/CsvUploadDropzone";
import { SelectDropdown } from "@/components/ui/SelectDropdown";
import {
  downloadChartPng,
  downloadChartSvg,
  serializeD3Svg,
  triggerDownload,
} from "@/lib/export/chartExport";
import {
  buildDefaultReportDraft,
  renderReportHtml,
  renderReportText,
  type EditableReportDraft,
} from "@/lib/report/generateReport";
import type { BrowserStreamResult } from "@/lib/pipeline/browserStreamPipeline";
import { exportObservationsToCsv } from "@/lib/pipeline/csvParser";
import {
  executeExplorerQuery,
  filterObservations,
} from "@/lib/pipeline/filterAndAggregate";
import type {
  CanonicalObservation,
  ComparisonMode,
  DataQualityReport,
  DatasetColumnMapping,
  DimensionCatalog,
  ExplorerQuery,
  ExplorerQueryResponse,
  NutsLevel,
  VisualizationIdiom,
} from "@/lib/types/data";

interface OverviewApiResponse {
  datasetId: string;
  mapping: DatasetColumnMapping;
  qualityReport: DataQualityReport;
  dimensions: DimensionCatalog;
  geographyCatalogs: {
    primary: { vintage: string; authority: string; entryCount: number; fetchedAt: string };
    fallback: { vintage: string; authority: string; entryCount: number; fetchedAt: string };
    levelDescriptions: Record<number, { label: string; shortLabel: string; description: string }>;
  };
  deploymentLimits: {
    maxServerUploadBytes: number;
    vercelRequestBodyLimitMb: number;
    note: string;
  };
}

type AppTab = "explorer" | "quality" | "notebook" | "learning";

const MONTHLY_CODES = [
  "M01",
  "M02",
  "M03",
  "M04",
  "M05",
  "M06",
  "M07",
  "M08",
  "M09",
  "M10",
  "M11",
  "M12",
];

const GITHUB_REPO_URL = "https://github.com/mohzys23/Data-Visualization";

/** Crisp official GitHub Octocat mark rendered at 24x24 viewBox. */
function GitHubIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
      />
    </svg>
  );
}

const LEVEL_LABELS: Record<NutsLevel, { name: string; code: string }> = {
  0: { name: "Country", code: "NUTS 0" },
  1: { name: "Macro", code: "NUTS 1" },
  2: { name: "Region", code: "NUTS 2" },
  3: { name: "Sub-region", code: "NUTS 3" },
};

async function safeParseJson<T>(res: Response): Promise<T & { error?: string }> {
  const ct = res.headers.get("content-type") ?? "";
  if (ct.includes("application/json")) {
    return (await res.json()) as T & { error?: string };
  }
  const text = await res.text();
  throw new Error(
    `Server returned HTTP ${res.status} (${text.slice(0, 120).trim() || "unexpected response"}). If you recently ran a build while dev server was running, restart npm run dev and refresh.`
  );
}

function buildInitialQuery(
  overview: OverviewApiResponse,
  localObservations?: CanonicalObservation[]
): ExplorerQuery {
  const { dimensions } = overview;
  const defaultLevel: NutsLevel = dimensions.availableLevels.includes(2)
    ? 2
    : (dimensions.availableLevels[0] ?? 0);

  let selectedYears = dimensions.years.slice(-2);
  if (localObservations && selectedYears.length > 0) {
    const yearSet = new Set(selectedYears);
    const hasNumericInSelectedYears = localObservations.some(
      (o) => yearSet.has(o.year) && o.value !== null
    );
    if (!hasNumericInSelectedYears) {
      const yearsWithNumeric = Array.from(
        new Set(localObservations.filter((o) => o.value !== null).map((o) => o.year))
      ).sort((a, b) => a - b);
      if (yearsWithNumeric.length > 0) {
        selectedYears = yearsWithNumeric.slice(-2);
      }
    }
  }

  const monthlyOnly = dimensions.months
    .filter((m) => !m.isAnnualTotal)
    .map((m) => m.code);

  const defaultUnit = dimensions.units.some((u) => u.code === "NR")
    ? "NR"
    : (dimensions.units[0]?.code ?? "NR");

  const residOptions = dimensions.categories.c_resid?.options ?? [];
  let defaultResid = residOptions.some((o) => o.code === "TOTAL")
    ? "TOTAL"
    : (residOptions[0]?.code ?? "TOTAL");

  if (localObservations && residOptions.length > 1 && !residOptions.some((o) => o.code === "TOTAL")) {
    const selYearSet = new Set(selectedYears);
    const countsInSlice = new Map<string, number>();
    for (const obs of localObservations) {
      if (
        obs.value !== null &&
        obs.unitCode === defaultUnit &&
        (selYearSet.size === 0 || selYearSet.has(obs.year))
      ) {
        const c = obs.categories.c_resid;
        if (c) countsInSlice.set(c, (countsInSlice.get(c) ?? 0) + 1);
      }
    }
    const ranked = [...residOptions].sort((a, b) => {
      const ca = countsInSlice.get(a.code) ?? 0;
      const cb = countsInSlice.get(b.code) ?? 0;
      if ((ca > 0) !== (cb > 0)) return ca > 0 ? -1 : 1;
      const score = (code: string) =>
        code
          .split(/\s*·\s*/)
          .reduce((acc, p) => acc + (p === "TOTAL" ? 3 : p === "EMP" || p === "FT" ? 1 : 0), 0);
      const sa = score(a.code);
      const sb = score(b.code);
      if (sa !== sb) return sb - sa;
      return cb - ca;
    });
    if (ranked[0]) {
      defaultResid = ranked[0].code;
    }
  }

  return {
    datasetId: overview.datasetId,
    countries: [],
    nutsLevel: defaultLevel,
    regions: [],
    years: selectedYears.length > 0 ? selectedYears : dimensions.years,
    months: monthlyOnly.length > 0 ? monthlyOnly : ["TOTAL"],
    unit: defaultUnit,
    cResid: defaultResid,
    comparisonMode: "places",
    includeEstimated: true,
    includeLowReliability: true,
    includeConfidential: true,
    includeLegacyNuts: true,
    page: 1,
    pageSize: 25,
    sortBy: "periodKey",
    sortDir: "asc",
    chartLimit: 20,
  };
}

/**
 * Dynamic, domain-agnostic EU Regional Data Explorer.
 * Clean visual hierarchy: prominent Upload CSV action, plain-language geography controls
 * (with optional NUTS statistical-unit details), collapsible advanced filters, and pure D3 charts.
 */
export function RegionalDataExplorer() {
  const [hasLoadedDataset, setHasLoadedDataset] = useState(false);
  const [hasUploadFile, setHasUploadFile] = useState(false);
  const [showFloatingGitHub, setShowFloatingGitHub] = useState(true);
  const [localDataset, setLocalDataset] = useState<BrowserStreamResult | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>("explorer");
  const [datasetId, setDatasetId] = useState<string | undefined>(undefined);
  const [overview, setOverview] = useState<OverviewApiResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [query, setQuery] = useState<ExplorerQuery | null>(null);
  const [activeIdiom, setActiveIdiom] = useState<VisualizationIdiom>("line");

  const [result, setResult] = useState<ExplorerQueryResponse | null>(null);
  const [loadingQuery, setLoadingQuery] = useState(false);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const [focus, setFocus] = useState<SelectedChartFocus | null>(null);
  const [showNutsInfo, setShowNutsInfo] = useState(false);
  const [showMonthGrid, setShowMonthGrid] = useState(false);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [showReportMenu, setShowReportMenu] = useState(false);
  const [showAllFilterChips, setShowAllFilterChips] = useState(false);
  const [chartViewLimit, setChartViewLimit] = useState<number | "all">(20);
  const [lastChartSvg, setLastChartSvg] = useState<string | null>(null);
  const [customDraft, setCustomDraft] = useState<EditableReportDraft | null>(null);
  const chartWrapperRef = useRef<HTMLDivElement | null>(null);

  const getSavedNotes = useCallback(() => {
    try {
      const raw = window.localStorage.getItem("eu-regional-notes-v1");
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }, []);

  const captureCurrentChartSvg = useCallback((): string | null => {
    const svgEl = chartWrapperRef.current?.querySelector("svg");
    if (!svgEl) return lastChartSvg;
    const { svgString } = serializeD3Svg(svgEl);
    return svgString;
  }, [lastChartSvg]);

  useEffect(() => {
    if (activeTab !== "explorer" || activeIdiom === "table" || !result) return;
    const timer = setTimeout(() => {
      const svgEl = chartWrapperRef.current?.querySelector("svg");
      if (svgEl) {
        setLastChartSvg(serializeD3Svg(svgEl).svgString);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [activeTab, activeIdiom, result]);

  const handleLocalDatasetLoaded = useCallback((ds: BrowserStreamResult) => {
    const nextOverview: OverviewApiResponse = {
      datasetId: ds.datasetId,
      mapping: ds.mapping,
      qualityReport: ds.qualityReport,
      dimensions: ds.dimensions,
      geographyCatalogs: ds.geographyCatalogs,
      deploymentLimits: {
        maxServerUploadBytes: 0,
        vercelRequestBodyLimitMb: 4.5,
        note: "Loaded locally via 1 MB browser streaming — nothing was uploaded or stored on Vercel.",
      },
    };
    setLocalDataset(ds);
    setDatasetId(ds.datasetId);
    setOverview(nextOverview);
    setQuery(buildInitialQuery(nextOverview, ds.observations));
    setResult(null);
    setFocus(null);
    setCustomDraft(null);
    setLastChartSvg(null);
    setHasLoadedDataset(true);
    setActiveTab("explorer");
  }, []);

  const loadOverview = useCallback(async (targetId?: string) => {
    setLoadingOverview(true);
    setOverviewError(null);
    try {
      const qs = targetId ? `?datasetId=${encodeURIComponent(targetId)}` : "";
      const res = await fetch(`/api/dataset/overview${qs}`);
      const data = await safeParseJson<OverviewApiResponse>(res);
      if (!res.ok) {
        throw new Error(data.error ?? `Failed to load dataset (HTTP ${res.status})`);
      }
      setLocalDataset(null);
      setOverview(data);
      setQuery(buildInitialQuery(data));
      setResult(null);
      setFocus(null);
      setHasLoadedDataset(true);
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : "Failed to load dataset.");
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    if (!hasLoadedDataset || localDataset) return;
    void loadOverview(datasetId);
  }, [hasLoadedDataset, localDataset, datasetId, loadOverview]);

  useEffect(() => {
    if (!overview || !query) return;
    if (query.regions.length === 0) {
      setResult(null);
      setLoadingQuery(false);
      setQueryError(null);
      return;
    }

    // Run client-side queries instantaneously in browser memory for locally streamed files
    if (localDataset) {
      try {
        setLoadingQuery(true);
        const data = executeExplorerQuery(localDataset.observations, query);
        setResult(data);
        const currentRec = data.recommendations.find((r) => r.idiom === activeIdiom);
        if (currentRec && currentRec.status === "disabled") {
          const fallback =
            data.recommendations.find((r) => r.status === "recommended") ??
            data.recommendations.find((r) => r.status === "available");
          if (fallback) setActiveIdiom(fallback.idiom);
        }
      } catch (err) {
        setQueryError(err instanceof Error ? err.message : "Failed to filter local dataset.");
      } finally {
        setLoadingQuery(false);
      }
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    const runQuery = async () => {
      setLoadingQuery(true);
      setQueryError(null);
      try {
        const res = await fetch("/api/dataset/query", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(query),
          signal: controller.signal,
        });
        const data = await safeParseJson<ExplorerQueryResponse>(res);
        if (!res.ok) {
          throw new Error(data.error ?? `Query failed (HTTP ${res.status})`);
        }
        if (!cancelled) {
          setResult(data);
          const currentRec = data.recommendations.find((r) => r.idiom === activeIdiom);
          if (currentRec && currentRec.status === "disabled") {
            const fallback =
              data.recommendations.find((r) => r.status === "recommended") ??
              data.recommendations.find((r) => r.status === "available");
            if (fallback) setActiveIdiom(fallback.idiom);
          }
        }
      } catch (err) {
        if (!cancelled && !(err instanceof DOMException && err.name === "AbortError")) {
          setQueryError(err instanceof Error ? err.message : "Failed to query dataset.");
        }
      } finally {
        if (!cancelled) setLoadingQuery(false);
      }
    };

    const timer = setTimeout(() => void runQuery(), 80);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [overview, localDataset, query, activeIdiom]);

  const availableRegions = useMemo(() => {
    if (!overview || !query) return [];
    const countrySet = new Set(query.countries);
    const hasLevels = overview.dimensions.availableLevels.length > 0;
    return overview.dimensions.regions
      .filter((r) => {
        if (hasLevels && r.level !== query.nutsLevel) return false;
        if (countrySet.size > 0 && r.countryCode && !countrySet.has(r.countryCode)) {
          return false;
        }
        if (!query.includeLegacyNuts && r.matchStatus === "matched_2021_legacy") {
          return false;
        }
        return true;
      })
      .map((r) => ({
        value: r.code,
        label: r.displayName,
        sublabel: r.code,
        badge: r.matchStatus === "matched_2021_legacy" ? "2021" : r.countryCode ?? undefined,
        badgeTone: (r.matchStatus === "matched_2021_legacy" ? "amber" : "neutral") as
          | "amber"
          | "neutral",
      }));
  }, [overview, query]);

  const availableLevelsForCountries = useMemo(() => {
    if (!overview || !query) return [0, 1, 2, 3] as NutsLevel[];
    if (query.countries.length === 0) return overview.dimensions.availableLevels;
    const set = new Set<NutsLevel>();
    for (const c of overview.dimensions.countries) {
      if (query.countries.includes(c.code)) {
        for (const lvl of c.availableLevels) set.add(lvl);
      }
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [overview, query]);

  // Ordered places matching the active chart idiom and ranked rows
  const activeChartPlaces = useMemo(() => {
    if (!result) {
      if (!query?.regions || !overview) return [];
      return query.regions.map((code) => {
        const reg = overview.dimensions.regions.find((r) => r.code === code);
        return { code, label: reg ? `${reg.displayName} (${code})` : code };
      });
    }

    if (activeIdiom === "bar") {
      return result.barChart.items.map((it) => ({
        code: it.geoCode,
        label: it.label,
      }));
    }

    if (activeIdiom === "grouped-bar" || activeIdiom === "stacked-bar") {
      return result.breakdownChart.groups.map((grp) => ({
        code: grp.geoCode,
        label: grp.groupLabel,
      }));
    }

    if (activeIdiom === "line") {
      return [...result.lineChart.series]
        .sort((a, b) => {
          const sumA = a.points.reduce((acc, pt) => acc + (pt.value ?? 0), 0);
          const sumB = b.points.reduce((acc, pt) => acc + (pt.value ?? 0), 0);
          return sumB - sumA;
        })
        .map((s) => ({
          code: s.geoCode,
          label: s.label,
        }));
    }

    // Default / Table: use comparative bar items order (descending total volume)
    return result.barChart.items.map((it) => ({
      code: it.geoCode,
      label: it.label,
    }));
  }, [result, activeIdiom, query?.regions, overview]);

  const displayedPlaceChips = useMemo(() => {
    if (chartViewLimit === "all") {
      if (showAllFilterChips || activeChartPlaces.length <= 20) {
        return activeChartPlaces;
      }
      return activeChartPlaces.slice(0, 20);
    }
    const limit = typeof chartViewLimit === "number" ? chartViewLimit : 20;
    return activeChartPlaces.slice(0, limit);
  }, [activeChartPlaces, chartViewLimit, showAllFilterChips]);

  const activeWarnings = useMemo(() => {
    if (!result) return [];
    return result.warnings
      .filter((w) => {
        if (w.includes("lines are currently visible")) {
          if (activeIdiom !== "line") return false;
          const visibleCount =
            chartViewLimit === "all"
              ? result.lineChart.series.length
              : typeof chartViewLimit === "number"
                ? Math.min(chartViewLimit, result.lineChart.series.length)
                : result.lineChart.series.length;
          if (visibleCount <= 10) return false;
          return true;
        }
        return true;
      })
      .map((w) => {
        if (w.includes("lines are currently visible")) {
          const visibleCount =
            chartViewLimit === "all"
              ? result.lineChart.series.length
              : typeof chartViewLimit === "number"
                ? Math.min(chartViewLimit, result.lineChart.series.length)
                : result.lineChart.series.length;
          return `${visibleCount} lines are currently visible. Comparing more than 8–10 lines makes the chart hard to read — choose fewer places or switch to the Bar Chart for easier comparison.`;
        }
        return w;
      });
  }, [result, activeIdiom, chartViewLimit]);

  const updateQuery = (patch: Partial<ExplorerQuery>) => {
    setQuery((prev) => (prev ? { ...prev, ...patch, page: patch.page ?? 1 } : prev));
  };

  const handleViewLimitChange = useCallback((limit: number | "all") => {
    setChartViewLimit(limit);
    updateQuery({ chartLimit: limit, page: 1 });
  }, []);

  const handleCountriesChange = (nextCountries: string[]) => {
    if (!overview || !query) return;
    const nextSet = new Set(nextCountries);
    const hasLevels = overview.dimensions.availableLevels.length > 0;
    // Keep only already-selected places that belong to the new country filter; never auto-pick places.
    const surviving = query.regions.filter((code) => {
      const reg = overview.dimensions.regions.find((r) => r.code === code);
      return (
        reg &&
        (!hasLevels || reg.level === query.nutsLevel) &&
        (nextSet.size === 0 || (reg.countryCode && nextSet.has(reg.countryCode)))
      );
    });
    updateQuery({ countries: nextCountries, regions: surviving });
    setFocus(null);
  };

  const handleLevelChange = (nextLevel: NutsLevel) => {
    if (!overview || !query) return;
    // Clear selected places cleanly when changing detail level instead of auto-selecting random regions.
    updateQuery({ nutsLevel: nextLevel, regions: [] });
    setFocus(null);
  };

  const handleExportCsv = async () => {
    if (!query) return;
    setExporting(true);
    try {
      if (localDataset) {
        const filtered = filterObservations(localDataset.observations, query);
        const csv = exportObservationsToCsv(filtered);
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `eu-regional-${query.unit.toLowerCase()}-nuts${query.nutsLevel}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        return;
      }

      const res = await fetch("/api/dataset/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(query),
      });
      if (!res.ok) {
        const data = await safeParseJson<{ error?: string }>(res);
        throw new Error(data.error ?? "Export failed.");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `eu-regional-${query.unit.toLowerCase()}-nuts${query.nutsLevel}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setQueryError(err instanceof Error ? err.message : "CSV export failed.");
    } finally {
      setExporting(false);
    }
  };

  const handleTableRowSelect = (obs: CanonicalObservation) => {
    setFocus({
      geoCode: obs.geoCode,
      label: `${obs.geoLabel} (${obs.geoCode})`,
      periodKey: obs.periodKey,
      value: obs.value,
      isTrueZero: obs.isTrueZero,
      obsFlag: obs.obsFlag,
      obsFlagLabel: obs.obsFlagLabel,
      confStatus: obs.confStatus,
      confStatusLabel: obs.confStatusLabel,
    });
  };

  if (!hasLoadedDataset && !loadingOverview) {
    return (
      <div className="min-h-screen bg-[#f6f7f9] text-slate-900">
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex w-full max-w-[1800px] items-center justify-between px-6 py-4">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-blue-700 text-white shadow-xs">
                <Globe2 className="h-4 w-4" />
              </span>
              <div>
                <h1 className="text-base font-bold tracking-tight text-slate-900">
                  EU Regional Data Explorer
                </h1>
                <p className="text-xs text-slate-500">
                  Dynamic European regional validation &amp; D3.js Information Visualization workbench
                </p>
              </div>
            </div>

            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open project on GitHub"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-800 shadow-2xs transition hover:border-slate-300 hover:bg-slate-50"
            >
              <GitHubIcon className="h-5 w-5 text-slate-900" />
              <span>GitHub</span>
            </a>
          </div>
        </header>

        <main className={`mx-auto px-6 ${hasUploadFile ? "max-w-7xl py-8" : "max-w-6xl py-10"}`}>
          <div className={hasUploadFile ? "mb-4" : "mb-8 text-center"}>
            {hasUploadFile ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    Review &amp; Map Your Dataset
                  </h2>
                  <p className="text-xs text-slate-500">
                    Inspect the sample rows below, adjust any column role if needed, then click{" "}
                    <strong className="font-medium text-slate-700">Analyze File</strong>.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setLocalDataset(null);
                    setDatasetId(undefined);
                    setHasUploadFile(false);
                    setHasLoadedDataset(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition hover:border-slate-300 hover:bg-slate-50"
                >
                  <Database className="h-3.5 w-3.5 text-slate-500" />
                  <span>Or open bundled Eurostat dataset</span>
                  <ArrowRight className="h-3 w-3 text-slate-400" />
                </button>
              </div>
            ) : (
              <>
                <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                  Explore European regional data on your own terms
                </h2>
                <p className="mx-auto mt-2 max-w-2xl text-sm text-slate-600">
                  No hardcoded countries, regions, or fixed dashboards. Drop any compatible CSV, TSV,
                  or Excel file right here in your browser, or open the bundled Eurostat dataset.
                </p>
              </>
            )}
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Persistent single slot: switches between 7 cols and full 12 cols without unmounting */}
            <div className={`min-w-0 ${hasUploadFile ? "lg:col-span-12" : "lg:col-span-7"}`}>
              <CsvUploadDropzone
                onLocalDatasetLoaded={(ds) => {
                  setHasUploadFile(false);
                  handleLocalDatasetLoaded(ds);
                }}
                onFilePresenceChange={setHasUploadFile}
              />
            </div>

            {!hasUploadFile && (
              <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-5">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white">
                      <Database className="h-4 w-4" />
                    </span>
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">
                        Provided Eurostat Dataset
                      </h2>
                      <p className="font-mono text-[11px] text-slate-500">tour_occ_nin2m</p>
                    </div>
                  </div>

                  <p className="mt-3 text-xs leading-relaxed text-slate-600">
                    Pre-indexed losslessly from the official Eurostat regional tourism file. Opens
                    with empty selections so you choose the countries, detail level, and places.
                  </p>

                  <dl className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
                    {[
                      ["Total Records", "587,590 rows"],
                      ["Countries", "35 European"],
                      ["Time Span", "2020 – 2025"],
                      ["NUTS Levels", "0, 1, 2 & 3"],
                    ].map(([k, v]) => (
                      <div key={k} className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2">
                        <dt className="text-[10px] font-medium text-slate-500">{k}</dt>
                        <dd className="mt-0.5 font-mono font-semibold text-slate-900">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setLocalDataset(null);
                    setDatasetId(undefined);
                    setHasLoadedDataset(true);
                  }}
                  className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800"
                >
                  <span>Open Eurostat Dataset</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {overviewError && (
            <p
              role="alert"
              className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
            >
              {overviewError}
            </p>
          )}

          {/* Subtle 3-Step Guide */}
          <div className="mt-8 grid gap-4 rounded-2xl border border-slate-200/80 bg-white/70 p-4 text-xs text-slate-600 sm:grid-cols-3">
            <div className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 font-mono text-[10px] font-bold text-white">
                1
              </span>
              <div>
                <p className="font-semibold text-slate-900">Load &amp; Audit</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Validates columns, flags, missingness, and GISCO NUTS 2024 + 2021 codes.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 font-mono text-[10px] font-bold text-white">
                2
              </span>
              <div>
                <p className="font-semibold text-slate-900">Pick Countries &amp; Places</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Filter by country, detail level, years, months, and metric — zero forced defaults.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 font-mono text-[10px] font-bold text-white">
                3
              </span>
              <div>
                <p className="font-semibold text-slate-900">Visualize &amp; Report</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Compare with D3 charts, save Analysis Notes, export PNG/SVG/CSV, and download
                  reports.
                </p>
              </div>
            </div>
          </div>

          {!hasUploadFile && (
            <div className="mt-4 rounded-2xl border border-slate-200/80 bg-white/80 p-5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-slate-900">
                  Which datasets work best? (Compatible with any Place × Time × Value table)
                </p>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[10px] font-medium text-slate-600">
                  .csv · .tsv · .xlsx
                </span>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/40 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">Eurostat NUTS Tables</span>
                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                      Best fit
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                    Bulk wide <code className="font-mono">.tsv</code> (
                    <code className="font-mono">dims,geo\TIME_PERIOD</code>) &amp; SDMX{" "}
                    <code className="font-mono">.csv</code> files auto-detect and join GISCO NUTS
                    0–3 hierarchies (e.g. <code className="font-mono">tour_*</code>,{" "}
                    <code className="font-mono">nama_10r_*</code>,{" "}
                    <code className="font-mono">demo_r_*</code>).
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      National &amp; Public Time-Series
                    </span>
                    <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-800">
                      Long format
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                    World Bank, OECD, WHO, or custom KPI sheets with{" "}
                    <strong>Place + Time + Numeric Value</strong> columns. Monthly dates (
                    <code className="font-mono">YYYY-MM</code>) unlock Line, Grouped &amp; Stacked
                    charts; annual (<code className="font-mono">YYYY</code>) uses Bar &amp; Table.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">Tips &amp; Requirements</span>
                    <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                      Checklist
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                    Rows need at least <strong>Geography</strong>, <strong>Time</strong>, and a{" "}
                    <strong>Numeric Value</strong> (optional <strong>Unit</strong> &amp;{" "}
                    <strong>Category</strong>). Unpivot non-Eurostat year-column tables before
                    dropping, and save legacy <code className="font-mono">.xls</code> as{" "}
                    <code className="font-mono">.xlsx</code>.
                  </p>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    );
  }

  if (loadingOverview) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f6f7f9] p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <Loader2 className="h-7 w-7 animate-spin text-blue-700" />
          <p className="text-sm font-medium text-slate-800">Loading dataset & European regions…</p>
        </div>
      </div>
    );
  }

  if (overviewError || !overview || !query) {
    return (
      <div className="mx-auto max-w-lg p-8">
        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-900">
          <p className="font-semibold">Unable to initialize dataset</p>
          <p className="mt-1 text-xs">{overviewError ?? "Unknown error."}</p>
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="mt-4 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-800"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const qr = overview.qualityReport;
  const activeUnit =
    overview.dimensions.units.find((u) => u.code === query.unit) ?? overview.dimensions.units[0];
  const hasMonthlyOptions = overview.dimensions.months.some((m) => !m.isAnnualTotal);
  const residenceOptions = overview.dimensions.categories.c_resid?.options ?? [];
  const hasDomesticForeign =
    residenceOptions.some((o) => o.code === "DOM") &&
    residenceOptions.some((o) => o.code === "FOR");

  const monthModeLabel =
    query.months.length === 1 && query.months[0] === "TOTAL"
      ? "Annual Total"
      : query.months.length === 12
        ? "All 12 Months"
        : query.months.join(",") === "M06,M07,M08,M09"
          ? "Summer (Jun–Sep)"
          : `${query.months.length} months`;

  const chartPills: Array<{ id: VisualizationIdiom; label: string; icon: React.ReactNode }> = [
    { id: "line", label: "Line", icon: <LineChart className="h-3.5 w-3.5" /> },
    { id: "bar", label: "Bar", icon: <BarChart3 className="h-3.5 w-3.5" /> },
    { id: "grouped-bar", label: "Grouped", icon: <Layers className="h-3.5 w-3.5" /> },
    { id: "stacked-bar", label: "Stacked", icon: <Layers className="h-3.5 w-3.5" /> },
    { id: "table", label: "Table", icon: <Table2 className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="min-h-screen bg-[#f6f7f9] text-slate-900">
      {/* Clean Single-Row Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex w-full max-w-[1800px] flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2 sm:px-6 sm:py-3">
          <div className="min-w-0">
            <h1 className="text-base font-bold tracking-tight text-slate-900">
              EU Regional Data Explorer
            </h1>
            <p className="truncate text-[11px] text-slate-500">
              {qr.sourceFileName} · {overview.dimensions.countries.length} countries ·{" "}
              {qr.validCanonicalRows.toLocaleString("en-US")} rows
            </p>
          </div>

          <nav
            aria-label="Workspace views"
            className="scrollbar-none flex items-center gap-0.5 overflow-x-auto rounded-xl bg-slate-100 p-1"
          >
            {[
              { id: "explorer" as const, label: "Explore", icon: <LineChart className="h-4 w-4" /> },
              { id: "quality" as const, label: "Data Quality", icon: <Database className="h-4 w-4" /> },
              { id: "notebook" as const, label: "Notes & Report", icon: <BookOpen className="h-4 w-4" /> },
              { id: "learning" as const, label: "Methodology", icon: <GraduationCap className="h-4 w-4" /> },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                title={tab.label}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition ${
                  activeTab === tab.id
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.icon}
                {/* Hide label on mobile — icon-only saves ~120 px; visible from sm+ */}
                <span className="hidden sm:inline">{tab.label}</span>
              </button>
            ))}
          </nav>

          <div className="relative flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setHasLoadedDataset(false);
                setLocalDataset(null);
                setOverview(null);
                setQuery(null);
                setResult(null);
                setFocus(null);
                setLastChartSvg(null);
                setDatasetId(undefined);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-slate-900"
            >
              <X className="h-3.5 w-3.5" />
              Clear / Upload New Data
            </button>

            <button
              type="button"
              onClick={() => setShowReportMenu((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
            >
              <FileText className="h-3.5 w-3.5" />
              Generate Report
              <ChevronDown className="h-3.5 w-3.5" />
            </button>

            {showReportMenu && (
              <div className="absolute top-full right-0 z-40 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
                {(() => {
                  const ctx = {
                    qualityReport: overview.qualityReport,
                    mapping: overview.mapping,
                    dimensions: overview.dimensions,
                    query,
                    result,
                    activeIdiom,
                    notes: getSavedNotes(),
                    embeddedChartSvg: captureCurrentChartSvg(),
                  };
                  let activeDraft;
                  try {
                    activeDraft = customDraft ?? buildDefaultReportDraft(ctx);
                  } catch {
                    return (
                      <p className="px-3 py-2 text-xs text-red-700">
                        Report preview unavailable. Select at least one place first.
                      </p>
                    );
                  }

                  return (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setShowReportMenu(false);
                          setActiveTab("notebook");
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-blue-700 hover:bg-blue-50"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        Edit Report &amp; Notes…
                      </button>

                      <div className="my-1 border-t border-slate-100" />

                      <button
                        type="button"
                        onClick={() => {
                          setShowReportMenu(false);
                          const html = renderReportHtml(activeDraft, ctx);
                          const win = window.open("", "_blank");
                          if (!win) {
                            triggerDownload(
                              new Blob([html], { type: "text/html;charset=utf-8" }),
                              "regional-data-report.html"
                            );
                            return;
                          }
                          win.document.write(html);
                          win.document.close();
                          win.focus();
                          setTimeout(() => win.print(), 250);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-800 hover:bg-blue-50 hover:text-blue-800"
                      >
                        <Printer className="h-3.5 w-3.5 text-blue-700" />
                        Print / Save PDF (with Chart)
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setShowReportMenu(false);
                          const html = renderReportHtml(activeDraft, ctx);
                          triggerDownload(
                            new Blob([html], { type: "text/html;charset=utf-8" }),
                            "regional-data-report.html"
                          );
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-50"
                      >
                        <FileText className="h-3.5 w-3.5 text-slate-600" />
                        HTML + Chart (.html)
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setShowReportMenu(false);
                          const html = renderReportHtml(activeDraft, ctx);
                          triggerDownload(
                            new Blob([html], { type: "application/msword;charset=utf-8" }),
                            "regional-data-report.doc"
                          );
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-50"
                      >
                        <FileText className="h-3.5 w-3.5 text-slate-600" />
                        Word Document (.doc)
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setShowReportMenu(false);
                          const txt = renderReportText(activeDraft, ctx);
                          triggerDownload(
                            new Blob([txt], { type: "text/plain;charset=utf-8" }),
                            "regional-data-report.txt"
                          );
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-50"
                      >
                        <Download className="h-3.5 w-3.5 text-slate-600" />
                        Plain Text (.txt)
                      </button>

                      <div className="my-1 border-t border-slate-100" />

                      <button
                        type="button"
                        disabled={!chartWrapperRef.current?.querySelector("svg")}
                        onClick={() => {
                          setShowReportMenu(false);
                          const svgEl = chartWrapperRef.current?.querySelector("svg");
                          if (svgEl) void downloadChartPng(svgEl, `chart-${query.unit.toLowerCase()}.png`);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <ImageIcon className="h-3.5 w-3.5 text-slate-600" />
                        Download Chart PNG
                      </button>

                      <button
                        type="button"
                        disabled={!chartWrapperRef.current?.querySelector("svg")}
                        onClick={() => {
                          setShowReportMenu(false);
                          const svgEl = chartWrapperRef.current?.querySelector("svg");
                          if (svgEl) downloadChartSvg(svgEl, `chart-${query.unit.toLowerCase()}.svg`);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Download className="h-3.5 w-3.5 text-slate-600" />
                        Download Chart SVG
                      </button>
                    </>
                  );
                })()}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-[1800px] px-6 py-5">
        {activeTab === "explorer" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[336px_minmax(0,1fr)]">
            {/* Compact Sidebar */}
            <aside className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:sticky lg:top-[72px] lg:max-h-[calc(100vh-92px)] lg:overflow-y-auto">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-blue-700" />
                  Filters
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setQuery(buildInitialQuery(overview, localDataset?.observations));
                    setFocus(null);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              </div>

              {/* Metric */}
              <div className="space-y-1.5">
                <SelectDropdown
                  id="metric-select"
                  label="Metric"
                  value={query.unit}
                  options={overview.dimensions.units.map((u) => ({
                    value: u.code,
                    label: u.label,
                    badge: u.code,
                  }))}
                  onChange={(val) => updateQuery({ unit: val })}
                />
              </div>

              {/* Dimension / Category slice (always visible when dataset is not DOM/FOR tourism) */}
              {!hasDomesticForeign && residenceOptions.length > 1 && (
                <div className="space-y-1.5">
                  <SelectDropdown
                    id="category-slice-select"
                    label={overview.dimensions.categories.c_resid?.displayName ?? "Category Slice"}
                    value={query.cResid}
                    options={residenceOptions.map((o) => ({
                      value: o.code,
                      label: o.code === "TOTAL" ? "Total (DOM + FOR)" : o.label,
                      description:
                        o.nonNullCount !== undefined
                          ? `${o.nonNullCount.toLocaleString()} numeric values`
                          : undefined,
                    }))}
                    onChange={(val) => updateQuery({ cResid: val })}
                  />
                </div>
              )}

              {/* Countries */}
              {overview.dimensions.countries.length > 0 && (
                <SearchableMultiSelect
                  id="countries"
                  label="Countries"
                  placeholder="Filter countries…"
                  options={overview.dimensions.countries.map((c) => ({
                    value: c.code,
                    label: c.name,
                    badge: c.code,
                    badgeTone: "neutral",
                  }))}
                  selected={query.countries}
                  onChange={handleCountriesChange}
                  maxHeightClass="max-h-32"
                />
              )}

              {/* Detail Level (Plain language + subtle NUTS code + optional info popover) */}
              {overview.dimensions.availableLevels.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-700">Detail Level</span>
                    <button
                      type="button"
                      onClick={() => setShowNutsInfo((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-blue-700"
                    >
                      <Info className="h-3 w-3" />
                      About NUTS
                    </button>
                  </div>
                  <div className="grid grid-cols-4 gap-1 rounded-lg bg-slate-100 p-1">
                    {([0, 1, 2, 3] as NutsLevel[]).map((lvl) => {
                      const supported = availableLevelsForCountries.includes(lvl);
                      const active = query.nutsLevel === lvl;
                      return (
                        <button
                          key={lvl}
                          type="button"
                          disabled={!supported}
                          onClick={() => handleLevelChange(lvl)}
                          className={`rounded-md px-1 py-1.5 text-center transition ${
                            active
                              ? "bg-white text-blue-700 shadow-xs"
                              : supported
                                ? "text-slate-600 hover:text-slate-900"
                                : "cursor-not-allowed text-slate-300"
                          }`}
                        >
                          <div className="text-[11px] font-semibold leading-tight">
                            {LEVEL_LABELS[lvl].name}
                          </div>
                          <div className="text-[9px] text-slate-400">
                            {LEVEL_LABELS[lvl].code}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  {showNutsInfo && (
                    <div className="space-y-1.5 rounded-lg border border-sky-200 bg-sky-50 p-2.5 text-[11px] leading-relaxed text-sky-950">
                      <p>
                        <strong>NUTS</strong> stands for{" "}
                        <strong className="text-blue-900">Nomenclature of Territorial Units for Statistics</strong>—the
                        European Union&apos;s standard system for dividing countries into comparable areas:
                      </p>
                      <ul className="list-disc pl-3.5 space-y-0.5 text-[10.5px] text-sky-900">
                        <li><strong>Level 0</strong>: Country (national totals)</li>
                        <li><strong>Level 1</strong>: Major socio-economic regions</li>
                        <li><strong>Level 2</strong>: Basic regions / provinces / counties</li>
                        <li><strong>Level 3</strong>: Small regions / districts (starts in 2024 for 19 countries)</li>
                      </ul>
                      <p className="text-[10px] text-sky-800 border-t border-sky-200/60 pt-1">
                        These statistical boundaries are designed for economic comparisons and may differ from local administrative provinces.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Places */}
              <SearchableMultiSelect
                id="regions"
                label={
                  overview.dimensions.availableLevels.length > 0
                    ? `Places (${LEVEL_LABELS[query.nutsLevel].name})`
                    : "Places"
                }
                placeholder="Search place name or code…"
                options={availableRegions}
                selected={query.regions}
                onChange={(next) => updateQuery({ regions: next })}
                maxHeightClass="max-h-40"
                emptyMessage="No places available for this country & level."
              />

              {/* Time Period */}
              <div className="space-y-2 border-t border-slate-100 pt-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-medium text-slate-700">Years</span>
                    <span className="text-[10px] text-slate-400">
                      ({query.years.length} of {overview.dimensions.years.length})
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        updateQuery({
                          years:
                            overview.dimensions.years.length > 2
                              ? overview.dimensions.years.slice(-2)
                              : [...overview.dimensions.years],
                        })
                      }
                      className="text-[11px] font-medium text-slate-500 hover:text-slate-900"
                      title="Reset to latest years"
                    >
                      Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => updateQuery({ years: [...overview.dimensions.years] })}
                      className="text-[11px] font-medium text-blue-700 hover:underline"
                      title="Select all available years"
                    >
                      All
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">
                  {overview.dimensions.years.map((y) => {
                    const active = query.years.includes(y);
                    return (
                      <button
                        key={y}
                        type="button"
                        onClick={() => {
                          const next = active
                            ? query.years.filter((yr) => yr !== y)
                            : [...query.years, y].sort((a, b) => a - b);
                          updateQuery({ years: next.length > 0 ? next : [y] });
                        }}
                        className={`rounded-md px-2 py-1 font-mono text-[11px] font-medium transition ${
                          active
                            ? "bg-blue-700 text-white"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {y}
                      </button>
                    );
                  })}
                </div>

                {hasMonthlyOptions && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-700">Months</span>
                      <button
                        type="button"
                        onClick={() => setShowMonthGrid((v) => !v)}
                        className="text-[11px] text-slate-500 hover:text-blue-700"
                      >
                        {showMonthGrid ? "Hide" : `Custom (${monthModeLabel})`}
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {[
                        { label: "All 12", codes: MONTHLY_CODES },
                        { label: "Summer", codes: ["M06", "M07", "M08", "M09"] },
                        { label: "Annual", codes: ["TOTAL"] },
                      ].map((preset) => {
                        const isMatch =
                          query.months.length === preset.codes.length &&
                          preset.codes.every((c) => query.months.includes(c));
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => updateQuery({ months: [...preset.codes] })}
                            className={`rounded-md py-1 text-[11px] font-medium transition ${
                              isMatch
                                ? "bg-slate-900 text-white"
                                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>

                    {showMonthGrid && (
                      <div className="grid grid-cols-4 gap-1 pt-1">
                        {overview.dimensions.months
                          .filter((m) => !m.isAnnualTotal)
                          .map((m) => {
                            const active = query.months.includes(m.code);
                            return (
                              <button
                                key={m.code}
                                type="button"
                                onClick={() => {
                                  const withoutTotal = query.months.filter((c) => c !== "TOTAL");
                                  const next = active
                                    ? withoutTotal.filter((c) => c !== m.code)
                                    : [...withoutTotal, m.code].sort();
                                  updateQuery({ months: next.length > 0 ? next : [m.code] });
                                }}
                                className={`rounded py-1 text-[11px] font-medium ${
                                  active
                                    ? "bg-blue-100 text-blue-800"
                                    : "bg-slate-50 text-slate-600 hover:bg-slate-100"
                                }`}
                              >
                                {m.label.slice(0, 3)}
                              </button>
                            );
                          })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Compare By */}
              <div className="space-y-1.5 border-t border-slate-100 pt-3">
                <span className="text-xs font-medium text-slate-700">Compare By</span>
                <div
                  className={`grid gap-1 rounded-lg bg-slate-100 p-1 ${
                    hasDomesticForeign ? "grid-cols-3" : "grid-cols-2"
                  }`}
                >
                  {(
                    [
                      { id: "places", label: "Places" },
                      ...(hasDomesticForeign
                        ? [{ id: "residence" as ComparisonMode, label: "Dom / For" }]
                        : []),
                      { id: "years", label: "Years" },
                    ] as Array<{ id: ComparisonMode; label: string }>
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() =>
                        updateQuery({
                          comparisonMode: mode.id,
                          cResid:
                            mode.id === "residence"
                              ? "ALL_PARTS"
                              : query.cResid === "ALL_PARTS"
                                ? "TOTAL"
                                : query.cResid,
                        })
                      }
                      className={`rounded-md py-1 text-[11px] font-medium transition ${
                        query.comparisonMode === mode.id
                          ? "bg-white text-blue-700 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Collapsible More Filters */}
              <div className="border-t border-slate-100 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAdvancedFilters((v) => !v)}
                  className="flex w-full items-center justify-between py-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  <span>
                    {hasDomesticForeign ? "More filters (Residence & Flags)" : "Data quality flags"}
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition ${showAdvancedFilters ? "rotate-180" : ""}`}
                  />
                </button>

                {showAdvancedFilters && (
                  <div className="mt-2 space-y-3 rounded-lg bg-slate-50 p-2.5 text-xs">
                    {hasDomesticForeign && residenceOptions.length > 0 && (
                      <SelectDropdown
                        label={overview.dimensions.categories.c_resid?.displayName ?? "Guest Residence"}
                        value={query.cResid}
                        options={[
                          ...residenceOptions.map((o) => ({
                            value: o.code,
                            label: o.code === "TOTAL" ? "Total (DOM + FOR)" : o.label,
                            badge: o.code,
                          })),
                          {
                            value: "ALL_PARTS",
                            label: "Both (Domestic + Foreign)",
                            badge: "DOM+FOR",
                          },
                        ]}
                        onChange={(val) =>
                          updateQuery({
                            cResid: val,
                            comparisonMode:
                              val === "ALL_PARTS" ? "residence" : query.comparisonMode,
                          })
                        }
                      />
                    )}

                    <div className="space-y-1.5 text-[11px] text-slate-700">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={query.includeEstimated}
                          onChange={(e) => updateQuery({ includeEstimated: e.target.checked })}
                        />
                        Estimated values (e)
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={query.includeLowReliability}
                          onChange={(e) => updateQuery({ includeLowReliability: e.target.checked })}
                        />
                        Low reliability (u)
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={query.includeConfidential}
                          onChange={(e) => updateQuery({ includeConfidential: e.target.checked })}
                        />
                        Confidential gaps (C)
                      </label>
                      <label
                        className="flex items-center gap-2"
                        title="Includes historical region codes from before the 2024 boundary revision (such as older Dutch and Portuguese regions) so you don't lose older data."
                      >
                        <input
                          type="checkbox"
                          checked={query.includeLegacyNuts}
                          onChange={(e) => updateQuery({ includeLegacyNuts: e.target.checked })}
                        />
                        <span>Older region borders (2021)</span>
                      </label>
                    </div>
                  </div>
                )}
              </div>
            </aside>

            {/* Main Visualization Workspace */}
            <div className="min-w-0 space-y-4">
              {queryError && (
                <div
                  role="alert"
                  className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800"
                >
                  <span>{queryError}</span>
                  <button
                    type="button"
                    onClick={() => setQueryError(null)}
                    className="rounded p-0.5 hover:bg-red-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {result && activeWarnings.length > 0 && (
                <div className="space-y-1 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-2.5 text-xs text-amber-950">
                  {activeWarnings.map((w) => (
                    <p key={w} className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                      <span>{w}</span>
                    </p>
                  ))}
                </div>
              )}

              {/* Compact KPI Strip */}
              {result && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
                    <p className="text-[11px] text-slate-500">Reported Data Points</p>
                    <p className="mt-0.5 font-mono text-lg font-bold text-slate-900 tabular-nums">
                      {result.summary.observedRows.toLocaleString("en-US")}
                      <span className="ml-1 text-xs font-normal text-slate-400">
                        / {result.summary.totalMatchingRows.toLocaleString("en-US")} total
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {result.summary.distinctGeoCount} place(s) · {result.summary.distinctPeriodCount}{" "}
                      period(s)
                      {result.summary.missingRows > 0 && (
                        <span className="text-rose-600"> ({result.summary.missingRows} missing)</span>
                      )}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
                    <p className="text-[11px] text-slate-500">
                      Average ({result.unitMeta.shortLabel})
                    </p>
                    <p className="mt-0.5 font-mono text-lg font-bold text-blue-700 tabular-nums">
                      {formatMetricValue(result.summary.mean, result.unitMeta)}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Range {formatMetricValue(result.summary.min, result.unitMeta)} –{" "}
                      {formatMetricValue(result.summary.max, result.unitMeta)}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
                    <p className="text-[11px] text-slate-500">Missing vs. True Zero</p>
                    <p className="mt-0.5 font-mono text-lg font-bold text-slate-900 tabular-nums">
                      {result.summary.missingRows}{" "}
                      <span className="text-xs font-normal text-slate-400">null</span>
                      <span className="mx-1.5 text-slate-300">/</span>
                      {result.summary.trueZeroRows}{" "}
                      <span className="text-xs font-normal text-sky-700">zero</span>
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {result.summary.confidentialRows} confidential (C)
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
                    <p className="text-[11px] text-slate-500">Quality Warnings</p>
                    <p className="mt-0.5 font-mono text-lg font-bold text-slate-900 tabular-nums">
                      {result.summary.estimatedRows + result.summary.lowReliabilityRows}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {result.summary.estimatedRows} est. (e) · {result.summary.lowReliabilityRows}{" "}
                      low rel. (u)
                    </p>
                  </div>
                </div>
              )}

              {/* Hero Chart Card */}
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-semibold text-slate-900">
                        {activeUnit?.label ?? query.unit}
                      </h2>
                      {loadingQuery && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                      )}
                    </div>
                    {result && (
                      <p className="mt-0.5 text-xs text-slate-500">
                        {result.aggregation.label} ·{" "}
                        {query.regions.length > 0 && query.regions.length > result.summary.distinctGeoCount
                          ? `${result.summary.distinctGeoCount} of ${query.regions.length} places with records`
                          : `${result.summary.distinctGeoCount} place${result.summary.distinctGeoCount === 1 ? "" : "s"}`}
                        {" · "}
                        {result.query.years.join(", ")}
                        {monthModeLabel !== "Annual Total" ? ` (${monthModeLabel})` : ""}
                      </p>
                    )}
                  </div>

                  {result && (
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
                        {chartPills.map((pill) => {
                          const rec = result.recommendations.find((r) => r.idiom === pill.id);
                          const disabled = rec?.status === "disabled";
                          const active = activeIdiom === pill.id;
                          return (
                            <button
                              key={pill.id}
                              type="button"
                              disabled={disabled}
                              title={disabled ? rec?.reason : undefined}
                              onClick={() => setActiveIdiom(pill.id)}
                              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                                active
                                  ? "bg-white text-blue-700 shadow-xs"
                                  : disabled
                                    ? "cursor-not-allowed text-slate-300"
                                    : "text-slate-600 hover:text-slate-900"
                              }`}
                            >
                              {pill.icon}
                              <span>{pill.label}</span>
                            </button>
                          );
                        })}
                      </div>

                      {activeIdiom !== "table" && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              const svgEl = chartWrapperRef.current?.querySelector("svg");
                              if (svgEl) {
                                void downloadChartPng(svgEl, `chart-${query.unit.toLowerCase()}.png`);
                              }
                            }}
                            title="Download high-res chart image (PNG)"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <ImageIcon className="h-3.5 w-3.5" />
                            PNG
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const svgEl = chartWrapperRef.current?.querySelector("svg");
                              if (svgEl) {
                                downloadChartSvg(svgEl, `chart-${query.unit.toLowerCase()}.svg`);
                              }
                            }}
                            title="Download vector chart (SVG)"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Download className="h-3.5 w-3.5" />
                            SVG
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Selected place chips following the active chart's ordered rows and limit */}
                {displayedPlaceChips.length > 0 && activeIdiom !== "line" && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {displayedPlaceChips.map((p) => {
                      const isSelected = focus?.geoCode === p.code;
                      return (
                        <div
                          key={p.code}
                          className={`inline-flex touch-manipulation items-center gap-1.5 rounded-full border pl-3 pr-2 py-1 text-xs font-medium transition ${
                            isSelected
                              ? "border-slate-900 bg-slate-900 text-white"
                              : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (focus?.geoCode === p.code) {
                                setFocus(null);
                              } else {
                                setFocus({
                                  geoCode: p.code,
                                  label: p.label,
                                  periodKey: "",
                                  value: null,
                                  isTrueZero: false,
                                  obsFlag: null,
                                  obsFlagLabel: null,
                                  confStatus: null,
                                  confStatusLabel: null,
                                });
                              }
                            }}
                            title="Click to highlight in chart"
                            className="max-w-[220px] truncate"
                          >
                            <span>{p.label}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateQuery({
                                regions: query.regions.filter((r) => r !== p.code),
                              })
                            }
                            aria-label={`Remove ${p.label}`}
                            title="Remove place"
                            className={`ml-1 rounded-full p-0.5 transition ${
                              isSelected
                                ? "text-slate-300 hover:bg-slate-700 hover:text-white"
                                : "text-slate-400 hover:bg-red-50 hover:text-red-600"
                            }`}
                          >
                            <span className="block text-sm leading-none font-bold">×</span>
                          </button>
                        </div>
                      );
                    })}
                    {chartViewLimit === "all" && activeChartPlaces.length > 20 && (
                      <button
                        type="button"
                        onClick={() => setShowAllFilterChips((v) => !v)}
                        className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-slate-100"
                      >
                        {showAllFilterChips ? "Show fewer places" : `+${activeChartPlaces.length - 20} more places`}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => updateQuery({ regions: [] })}
                      className="ml-1 text-xs font-medium text-slate-500 hover:text-red-600"
                    >
                      Clear places
                    </button>
                  </div>
                )}

                <div ref={chartWrapperRef} className="mt-4">
                  {query.regions.length === 0 ? (
                    <div className="flex min-h-80 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-6 py-8 text-center">
                      <p className="text-base font-semibold text-slate-900 sm:text-lg">
                        Pick places to compare ({availableRegions.length} available at{" "}
                        {LEVEL_LABELS[query.nutsLevel].name})
                      </p>
                      <p className="mt-1.5 max-w-lg text-xs text-slate-600 sm:text-sm">
                        Click any places below to add them immediately, or filter by Country &amp;
                        search in the sidebar. Nothing is auto-selected when you switch levels.
                      </p>

                      {availableRegions.length > 0 && (
                        <div className="mt-5 flex max-w-3xl flex-wrap justify-center gap-2.5">
                          {availableRegions.slice(0, 18).map((r) => (
                            <button
                              key={r.value}
                              type="button"
                              onClick={() => updateQuery({ regions: [...query.regions, r.value] })}
                              className="inline-flex touch-manipulation items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 shadow-2xs transition hover:border-blue-600 hover:bg-blue-50 hover:text-blue-800 sm:text-sm"
                            >
                              <Plus className="h-3.5 w-3.5 text-blue-600" />
                              <span>{r.label}</span>
                              <span className="font-mono text-xs text-slate-400">
                                {r.value}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                      {availableRegions.length > 18 && (
                        <p className="mt-3.5 text-xs text-slate-500">
                          Showing 18 of {availableRegions.length} — use the Country or Places search
                          on the left to narrow down.
                        </p>
                      )}
                    </div>
                  ) : !result ? (
                    <div className="flex h-80 items-center justify-center text-xs text-slate-400">
                      Loading chart…
                    </div>
                  ) : activeIdiom === "line" ? (
                    <D3MonthlyLineChart
                      periods={result.lineChart.periods}
                      series={result.lineChart.series}
                      unitMeta={result.unitMeta}
                      aggregationExplanation={result.aggregation.explanation}
                      selectedGeoCode={focus?.geoCode ?? null}
                      onSelectFocus={setFocus}
                      onRemoveGeo={(geoCode) =>
                        updateQuery({
                          regions: query.regions.filter((r) => r !== geoCode),
                        })
                      }
                      viewLimit={chartViewLimit}
                      onViewLimitChange={handleViewLimitChange}
                    />
                  ) : activeIdiom === "bar" ? (
                    <D3ComparativeBarChart
                      items={result.barChart.items}
                      unitMeta={result.unitMeta}
                      aggregationNote={result.barChart.aggregationNote}
                      selectedGeoCode={focus?.geoCode ?? null}
                      viewLimit={chartViewLimit}
                      onViewLimitChange={handleViewLimitChange}
                      onSelectGeo={(code, item) =>
                        setFocus({
                          geoCode: code,
                          label: item.label,
                          periodKey: item.periodDescription,
                          value: item.value,
                          isTrueZero: item.isTrueZero,
                          obsFlag: item.flaggedCount > 0 ? "flagged" : null,
                          obsFlagLabel:
                            item.flaggedCount > 0
                              ? `${item.flaggedCount} quality warning${item.flaggedCount === 1 ? "" : "s"}`
                              : null,
                          confStatus: item.confidentialCount > 0 ? "C" : null,
                          confStatusLabel:
                            item.confidentialCount > 0
                              ? `${item.confidentialCount} confidential month(s)`
                              : null,
                        })
                      }
                    />
                  ) : activeIdiom === "grouped-bar" || activeIdiom === "stacked-bar" ? (
                    <D3BreakdownBarChart
                      mode={activeIdiom === "stacked-bar" ? "stacked" : "grouped"}
                      groups={result.breakdownChart.groups}
                      partLabels={result.breakdownChart.partLabels}
                      unitMeta={result.unitMeta}
                      aggregationNote={result.breakdownChart.aggregationNote}
                      selectedGeoCode={focus?.geoCode ?? null}
                      viewLimit={chartViewLimit}
                      onViewLimitChange={handleViewLimitChange}
                      onSelectGeo={(code, label, val) =>
                        setFocus({
                          geoCode: code,
                          label,
                          periodKey: query.years.join(", "),
                          value: val,
                          isTrueZero: val === 0,
                          obsFlag: null,
                          obsFlagLabel: null,
                          confStatus: null,
                          confStatusLabel: null,
                        })
                      }
                    />
                  ) : (
                    <RecordsTable
                      rows={result.table.rows}
                      page={result.table.page}
                      totalRows={result.table.totalRows}
                      totalPages={result.table.totalPages}
                      unitMeta={result.unitMeta}
                      selectedGeoCode={focus?.geoCode ?? null}
                      selectedPeriodKey={focus?.periodKey ?? null}
                      exporting={exporting}
                      onPageChange={(p) => updateQuery({ page: p })}
                      onExportCsv={() => void handleExportCsv()}
                      onRowSelect={handleTableRowSelect}
                      sortBy={query?.sortBy}
                      sortDir={query?.sortDir}
                      onSortChange={(col, dir) =>
                        updateQuery({ sortBy: col, sortDir: dir, page: 1 })
                      }
                      searchFilter={query?.tableSearch ?? ""}
                      onSearchChange={(val) =>
                        updateQuery({ tableSearch: val || undefined, page: 1 })
                      }
                    />
                  )}
                </div>

                {focus && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="rounded bg-blue-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                        Selected
                      </span>
                      <span className="font-semibold text-slate-900">{focus.label}</span>
                      {focus.periodKey && !focus.label.includes(focus.periodKey) && (
                        <span className="rounded bg-blue-100 px-2 py-0.5 font-medium text-blue-900">
                          {focus.periodKey}
                        </span>
                      )}
                      <span className="font-mono font-bold text-blue-800 tabular-nums">
                        {result
                          ? formatMetricValue(focus.value, result.unitMeta)
                          : String(focus.value ?? "null")}
                      </span>
                      {focus.isTrueZero && (
                        <span className="rounded bg-sky-100 px-2 py-0.5 font-medium text-sky-800">
                          True Zero (0.0)
                        </span>
                      )}
                      {focus.confStatus && (
                        <span className="rounded bg-red-100 px-2 py-0.5 font-medium text-red-800">
                          {focus.confStatusLabel ?? "Withheld for privacy"}
                        </span>
                      )}
                      {focus.obsFlag && (
                        <span className="rounded bg-amber-100 px-2 py-0.5 font-medium text-amber-900">
                          {focus.obsFlagLabel ?? "Quality warning"}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {focus.periodKey && query?.tableSearch !== focus.periodKey && (
                        <button
                          type="button"
                          onClick={() =>
                            updateQuery({ tableSearch: focus.periodKey ?? undefined, page: 1 })
                          }
                          className="rounded-md bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-xs hover:bg-blue-700 transition"
                        >
                          Show {focus.periodKey} in table
                        </button>
                      )}
                      {query?.tableSearch && (
                        <button
                          type="button"
                          onClick={() => updateQuery({ tableSearch: undefined, page: 1 })}
                          className="rounded-md bg-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-300 transition"
                        >
                          Clear filter ({query.tableSearch})
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setFocus(null);
                          if (query?.tableSearch) updateQuery({ tableSearch: undefined, page: 1 });
                        }}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-500 hover:bg-blue-100 hover:text-slate-900"
                        aria-label="Clear selection"
                      >
                        <span>Clear</span>
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* Coordinated Records Table below chart */}
              {result && activeIdiom !== "table" && (
                <RecordsTable
                  rows={result.table.rows}
                  page={result.table.page}
                  totalRows={result.table.totalRows}
                  totalPages={result.table.totalPages}
                  unitMeta={result.unitMeta}
                  selectedGeoCode={focus?.geoCode ?? null}
                  selectedPeriodKey={focus?.periodKey ?? null}
                  exporting={exporting}
                  onPageChange={(p) => updateQuery({ page: p })}
                  onExportCsv={() => void handleExportCsv()}
                  onRowSelect={handleTableRowSelect}
                  sortBy={query?.sortBy}
                  sortDir={query?.sortDir}
                  onSortChange={(col, dir) =>
                    updateQuery({ sortBy: col, sortDir: dir, page: 1 })
                  }
                  searchFilter={query?.tableSearch ?? ""}
                  onSearchChange={(val) =>
                    updateQuery({ tableSearch: val || undefined, page: 1 })
                  }
                />
              )}
            </div>
          </div>
        )}

        {activeTab === "quality" && (
          <DataQualityPanel
            qualityReport={overview.qualityReport}
            mapping={overview.mapping}
            geographyCatalogs={overview.geographyCatalogs}
            deploymentLimits={overview.deploymentLimits}
            onSwitchDataset={() => {
              setHasLoadedDataset(false);
              setLocalDataset(null);
              setOverview(null);
              setQuery(null);
              setResult(null);
              setFocus(null);
              setDatasetId(undefined);
            }}
          />
        )}

        {activeTab === "notebook" && (() => {
          const ctx = {
            qualityReport: overview.qualityReport,
            mapping: overview.mapping,
            dimensions: overview.dimensions,
            query,
            result,
            activeIdiom,
            notes: getSavedNotes(),
            embeddedChartSvg: lastChartSvg,
          };
          const activeDraft = customDraft ?? buildDefaultReportDraft(ctx);
          return (
            <StudyNotebook
              query={query}
              activeIdiom={activeIdiom}
              result={result}
              qualityReport={overview.qualityReport}
              mapping={overview.mapping}
              dimensions={overview.dimensions}
              lastChartSvg={lastChartSvg}
              draft={activeDraft}
              onChangeDraft={(next) => setCustomDraft(next)}
              onResetDraft={() => setCustomDraft(buildDefaultReportDraft(ctx))}
            />
          );
        })()}

        {activeTab === "learning" && <InfoVisGuidePanel />}
      </main>

      {showFloatingGitHub && (
        <div className="fixed right-4 bottom-4 z-40 flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/95 p-1.5 pr-3 shadow-xl backdrop-blur-sm print:hidden">
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open project on GitHub"
            className="inline-flex items-center gap-2.5 rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700"
          >
            <GitHubIcon className="h-5 w-5" />
            <span>GitHub</span>
          </a>
          <button
            type="button"
            onClick={() => setShowFloatingGitHub(false)}
            aria-label="Dismiss GitHub shortcut"
            title="Dismiss"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
