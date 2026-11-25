import type {
  DataQualityReport,
  DatasetColumnMapping,
  DimensionCatalog,
  ExplorerQuery,
  ExplorerQueryResponse,
  VisualizationIdiom,
} from "@/lib/types/data";
import { formatMetricValue } from "@/components/charts/chartUtils";

export interface StudyNoteInput {
  id: string;
  createdAt: string;
  question: string;
  visualization: VisualizationIdiom;
  filterSnapshot: string;
  observedFacts: string;
  userInterpretation: string;
}

export interface EditableReportDraft {
  title: string;
  author: string;
  overviewText: string;
  dataQualityText: string;
  methodologyText: string;
  findingsText: string;
}

export interface ReportContextInput {
  qualityReport: DataQualityReport;
  mapping: DatasetColumnMapping;
  dimensions: DimensionCatalog;
  query: ExplorerQuery;
  result: ExplorerQueryResponse | null;
  activeIdiom: VisualizationIdiom;
  notes: StudyNoteInput[];
  embeddedChartSvg?: string | null;
}

function escapeHtml(str: string): string {
  return str
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function paragraphsToHtml(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => `<p>${escapeHtml(block).replaceAll("\n", "<br/>")}</p>`)
    .join("\n");
}

/**
 * Generates clean, neutral, editable default report sections populated from the
 * currently loaded dataset and active chart selection.
 */
export function buildDefaultReportDraft(ctx: ReportContextInput): EditableReportDraft {
  const { qualityReport: qr, dimensions, query, result, activeIdiom, notes } = ctx;
  const geo = qr.geoValidation;
  const levelsText = dimensions.availableLevels.map((l) => `NUTS ${l}`).join(", ") || "Custom";
  const yearsText =
    dimensions.years.length > 0
      ? `${dimensions.years[0]}–${dimensions.years[dimensions.years.length - 1]}`
      : "N/A";

  const overviewText = result
    ? `This report summarizes regional observations from "${qr.sourceFileName}" using the ${activeIdiom} view.\n` +
      `Active selection: ${result.unitMeta.label} (${result.unitMeta.code}) across ${query.regions.length} place(s), ` +
      `years ${query.years.join(", ")} (${query.months.join(", ")}), yielding ${result.summary.observedRows.toLocaleString("en-US")} observed records ` +
      `(min: ${formatMetricValue(result.summary.min, result.unitMeta)}, max: ${formatMetricValue(result.summary.max, result.unitMeta)}, mean: ${formatMetricValue(result.summary.mean, result.unitMeta)}).`
    : `This report summarizes regional observations from "${qr.sourceFileName}" (${qr.validCanonicalRows.toLocaleString("en-US")} canonical rows across ${dimensions.countries.length} countries, years ${yearsText}).`;

  const dataQualityText =
    `Source file: ${qr.sourceFileName} (${(qr.sourceFileSizeBytes / (1024 * 1024)).toFixed(2)} MB)\n` +
    `Rows: ${qr.totalSourceRows.toLocaleString("en-US")} source -> ${qr.validCanonicalRows.toLocaleString("en-US")} valid (${qr.droppedInvalidRows} dropped, ${qr.duplicateKeyRows} duplicate keys)\n` +
    `Geography: ${geo.totalDistinctGeoCodes} distinct codes (${levelsText}) — ${geo.matchedPrimary2024Count} matched ${geo.primaryCatalogVintage}, ${geo.matchedFallback2021Count} legacy ${geo.fallbackCatalogVintage}, ${geo.supranationalAggregateCount} aggregate(s), ${geo.unmatchedCount} unmatched.\n` +
    `Missing vs. Zeros: ${qr.missingValueRows.toLocaleString("en-US")} missing/suppressed (kept as null, never zero) | ${qr.trueZeroRows.toLocaleString("en-US")} true observed zeros.`;

  const methodologyText =
    `Data processing follows a 5-stage pipeline (Ingestion -> Validation -> Column Mapping -> Filtering/Aggregation -> D3 Visualization).\n` +
    (result
      ? `Current aggregation: ${result.aggregation.label} — ${result.aggregation.explanation}`
      : `Charts enforce unit additivity and break lines across missing observations without interpolation.`);

  const findingsText =
    notes.length > 0
      ? notes
          .map(
            (n, i) =>
              `Finding ${notes.length - i}: ${n.question}\n` +
              `Filters: ${n.filterSnapshot}\n` +
              `Observed: ${n.observedFacts}\n` +
              `Notes: ${n.userInterpretation}`
          )
          .join("\n\n")
      : "Add your own observations, takeaways, or commentary here.";

  return {
    title: `Regional Data Analysis Report — ${qr.sourceFileName}`,
    author: "",
    overviewText,
    dataQualityText,
    methodologyText,
    findingsText,
  };
}

/**
 * Renders the user-edited report into clean Plain Text (.txt).
 */
export function renderReportText(
  draft: EditableReportDraft,
  ctx: ReportContextInput
): string {
  const { qualityReport: qr, mapping } = ctx;
  const title = draft.title.trim() || "Regional Data Analysis Report";
  const underline = "=".repeat(Math.min(72, Math.max(20, title.length)));

  return [
    title,
    underline,
    `Generated: ${new Date().toLocaleString()}`,
    draft.author.trim() ? `Author / Organization: ${draft.author.trim()}` : null,
    `Dataset: ${qr.sourceFileName} (${qr.structureId ?? mapping.name})`,
    "",
    "1. OVERVIEW & KEY METRICS",
    "-------------------------",
    draft.overviewText.trim(),
    "",
    "2. DATA QUALITY & GEOGRAPHIC COVERAGE",
    "-------------------------------------",
    draft.dataQualityText.trim(),
    "",
    "3. METHODOLOGY & AGGREGATION",
    "----------------------------",
    draft.methodologyText.trim(),
    "",
    "4. FINDINGS & INTERPRETATION",
    "----------------------------",
    draft.findingsText.trim(),
    "",
    "5. LIMITATIONS & CLEANING RULES",
    "-------------------------------",
    ...qr.cleaningRules.map(
      (r) => `- ${r.title} (${r.affectedRows.toLocaleString("en-US")} rows): ${r.description}`
    ),
    ...qr.limitations.map((l) => `- ${l}`),
    "",
  ]
    .filter((line) => line !== null)
    .join("\n");
}

/**
 * Renders the user-edited report into a self-contained HTML / Word-friendly / Print-to-PDF document
 * embedding the live D3 chart figure and filtered summary table.
 */
export function renderReportHtml(
  draft: EditableReportDraft,
  ctx: ReportContextInput
): string {
  const { qualityReport: qr, mapping, query, result, activeIdiom, embeddedChartSvg } = ctx;
  const title = draft.title.trim() || "Regional Data Analysis Report";

  const chartSection = embeddedChartSvg
    ? `<div class="chart-box">
        <div class="chart-caption">Visualization Figure (${escapeHtml(activeIdiom)} · ${escapeHtml(result?.unitMeta.label ?? query.unit)})</div>
        ${embeddedChartSvg}
      </div>`
    : `<p class="muted">No active chart SVG captured. Open the Explore tab with at least 1 selected place to include a chart figure.</p>`;

  const sliceRows = result
    ? `<table>
        <tr><th>Metric</th><td>${escapeHtml(result.unitMeta.label)} (${escapeHtml(result.unitMeta.code)})</td></tr>
        <tr><th>Geography</th><td>Countries: ${escapeHtml(query.countries.join(", ") || "All")} · Level: NUTS ${query.nutsLevel} · Places (${query.regions.length}): ${escapeHtml(query.regions.join(", ") || "None")}</td></tr>
        <tr><th>Time Window</th><td>Years: ${escapeHtml(query.years.join(", "))} · Months: ${escapeHtml(query.months.join(", "))}</td></tr>
        <tr><th>Aggregation</th><td>${escapeHtml(result.aggregation.label)} — ${escapeHtml(result.aggregation.explanation)}</td></tr>
        <tr><th>Observed Summary</th><td>${result.summary.observedRows.toLocaleString("en-US")} observed / ${result.summary.totalMatchingRows.toLocaleString("en-US")} matching · Min: ${escapeHtml(formatMetricValue(result.summary.min, result.unitMeta))} · Max: ${escapeHtml(formatMetricValue(result.summary.max, result.unitMeta))} · Mean: ${escapeHtml(formatMetricValue(result.summary.mean, result.unitMeta))}</td></tr>
        <tr><th>Missingness &amp; Flags</th><td>${result.summary.missingRows} null (${result.summary.confidentialRows} confidential C) · ${result.summary.trueZeroRows} true zeros · ${result.summary.estimatedRows} estimated (e) · ${result.summary.lowReliabilityRows} low reliability (u)</td></tr>
      </table>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; line-height: 1.6; max-width: 960px; margin: 36px auto; padding: 0 24px; }
    h1 { font-size: 24px; margin-bottom: 4px; }
    h2 { font-size: 17px; border-bottom: 1px solid #cbd5e1; padding-bottom: 5px; margin-top: 28px; }
    p, li { font-size: 13px; color: #334155; }
    .meta { font-size: 12px; color: #64748b; }
    .muted { font-size: 12px; color: #64748b; font-style: italic; }
    table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 12.5px; }
    th, td { border: 1px solid #cbd5e1; padding: 7px 10px; text-align: left; }
    th { background: #f8fafc; width: 200px; color: #0f172a; }
    .chart-box { border: 1px solid #cbd5e1; border-radius: 10px; padding: 14px; margin: 16px 0; background: #fff; overflow: hidden; }
    .chart-box svg { width: 100%; height: auto; display: block; }
    .chart-caption { font-size: 12px; font-weight: 600; color: #334155; margin-bottom: 8px; }
    @media print { body { margin: 12px; } .chart-box { break-inside: avoid; } }
  </style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <p class="meta">
    <strong>Dataset:</strong> ${escapeHtml(qr.sourceFileName)} (${escapeHtml(qr.structureId ?? mapping.name)})<br/>
    ${draft.author.trim() ? `<strong>Author / Organization:</strong> ${escapeHtml(draft.author.trim())}<br/>` : ""}
    <strong>Generated:</strong> ${escapeHtml(new Date().toLocaleString())}
  </p>

  <h2>1. Overview &amp; Key Metrics</h2>
  ${paragraphsToHtml(draft.overviewText)}
  ${chartSection}
  ${sliceRows}

  <h2>2. Data Quality &amp; Geographic Coverage</h2>
  ${paragraphsToHtml(draft.dataQualityText)}

  <h2>3. Methodology &amp; Aggregation</h2>
  ${paragraphsToHtml(draft.methodologyText)}

  <h2>4. Findings &amp; Interpretation</h2>
  ${paragraphsToHtml(draft.findingsText)}

  <h2>5. Cleaning Rules &amp; Limitations</h2>
  <ul>
    ${qr.cleaningRules.map((r) => `<li><strong>${escapeHtml(r.title)}</strong> (${r.affectedRows.toLocaleString("en-US")} rows): ${escapeHtml(r.description)}</li>`).join("")}
    ${qr.limitations.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}
  </ul>
</body>
</html>`;
}
