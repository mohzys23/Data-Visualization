import { formatMetricValue } from "@/components/charts/chartUtils";
import type {
  DataQualityReport,
  ExplorerQuery,
  ExplorerQueryResponse,
  VisualizationIdiom,
} from "@/lib/types/data";

export interface ChartExportMetadata {
  title: string;
  subtitle: string;
  footer: string;
  fileNameBase: string;
}

interface StoredStudyEntry {
  id: string;
  createdAt: string;
  question: string;
  idiom: string;
  selectionsSummary: string;
  observedFacts: string;
  interpretation?: string;
  userInterpretation?: string;
}

function sanitizeFileSegment(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function serializeSvgElement(svgEl: SVGSVGElement): {
  svgString: string;
  width: number;
  height: number;
} {
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  const rect = svgEl.getBoundingClientRect();
  const width = Math.max(400, Math.round(Number(svgEl.getAttribute("width")) || rect.width || 800));
  const height = Math.max(
    240,
    Math.round(Number(svgEl.getAttribute("height")) || rect.height || 400)
  );

  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("xmlns:xlink", "http://www.w3.org/1999/xlink");
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));
  clone.setAttribute("viewBox", `0 0 ${width} ${height}`);

  // Ensure crisp readable typography when opened outside the browser DOM
  const styleEl = document.createElementNS("http://www.w3.org/2000/svg", "style");
  styleEl.textContent = `
    text { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif; }
  `;
  clone.insertBefore(styleEl, clone.firstChild);

  const bgRect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  bgRect.setAttribute("x", "0");
  bgRect.setAttribute("y", "0");
  bgRect.setAttribute("width", String(width));
  bgRect.setAttribute("height", String(height));
  bgRect.setAttribute("fill", "#ffffff");
  clone.insertBefore(bgRect, styleEl.nextSibling);

  const serializer = new XMLSerializer();
  const svgString = `<?xml version="1.0" encoding="UTF-8"?>\n${serializer.serializeToString(clone)}`;
  return { svgString, width, height };
}

/**
 * Renders an active D3 SVG chart onto a 2x Hi-DPI canvas with editorial title,
 * subtitle, and attribution footer, returning a PNG data URL.
 */
export async function renderChartToPngDataUrl(
  svgEl: SVGSVGElement,
  meta: ChartExportMetadata
): Promise<string> {
  const { svgString, width, height } = serializeSvgElement(svgEl);
  const svgBlob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Could not rasterize D3 SVG chart to PNG."));
      image.src = svgUrl;
    });

    const scale = 2; // 2x Retina quality
    const padX = 28;
    const headerH = 66;
    const footerH = 34;
    const totalW = width + padX * 2;
    const totalH = height + headerH + footerH;

    const canvas = document.createElement("canvas");
    canvas.width = totalW * scale;
    canvas.height = totalH * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable.");

    ctx.scale(scale, scale);

    // Clean white card background
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, totalW, totalH);

    // Subtle border
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, totalW - 1, totalH - 1);

    // Title & Subtitle
    ctx.fillStyle = "#0f172a";
    ctx.font = '700 16px -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif';
    ctx.fillText(meta.title, padX, 28, totalW - padX * 2);

    ctx.fillStyle = "#475569";
    ctx.font = '400 11.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif';
    ctx.fillText(meta.subtitle, padX, 48, totalW - padX * 2);

    // Divider
    ctx.strokeStyle = "#f1f5f9";
    ctx.beginPath();
    ctx.moveTo(padX, headerH - 6);
    ctx.lineTo(totalW - padX, headerH - 6);
    ctx.stroke();

    // Draw SVG chart
    ctx.drawImage(img, padX, headerH, width, height);

    // Footer attribution
    ctx.fillStyle = "#64748b";
    ctx.font = '400 10.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif';
    ctx.fillText(meta.footer, padX, totalH - 12, totalW - padX * 2);

    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

/** Downloads the active D3 chart as a 2x Hi-DPI PNG image. */
export async function downloadChartAsPng(
  svgEl: SVGSVGElement,
  meta: ChartExportMetadata
): Promise<void> {
  const dataUrl = await renderChartToPngDataUrl(svgEl, meta);
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = `${sanitizeFileSegment(meta.fileNameBase)}.png`;
  a.click();
}

/** Downloads the active D3 chart as a standalone publication-ready SVG vector file. */
export function downloadChartAsSvg(svgEl: SVGSVGElement, fileNameBase: string): void {
  const { svgString } = serializeSvgElement(svgEl);
  const blob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${sanitizeFileSegment(fileNameBase)}.svg`;
  a.click();
  URL.revokeObjectURL(url);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function readSavedStudyNotes(): StoredStudyEntry[] {
  const keys = ["eu-tourism-study-notebook-v1", "eu-tourism-infovis-study-records-v1"];
  for (const k of keys) {
    try {
      const raw = window.localStorage.getItem(k);
      if (raw) {
        const parsed = JSON.parse(raw) as StoredStudyEntry[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Ignore storage access errors
    }
  }
  return [];
}

/**
 * Generates a clean, print-ready Analysis Report (HTML -> Save as PDF via browser print dialog)
 * embedding the live high-res D3 chart, exact filtered KPIs, active filters, aggregation disclosure,
 * warnings, Study Notebook entries, and sample records.
 */
export async function openPrintablePdfReport(params: {
  svgEl: SVGSVGElement | null;
  chartMeta: ChartExportMetadata;
  qualityReport: DataQualityReport;
  query: ExplorerQuery;
  result: ExplorerQueryResponse;
  activeIdiom: VisualizationIdiom;
}): Promise<void> {
  const { svgEl, chartMeta, qualityReport, query, result, activeIdiom } = params;

  let chartImgHtml = `<p class="muted">No SVG chart active (Table view selected).</p>`;
  if (svgEl) {
    try {
      const pngUrl = await renderChartToPngDataUrl(svgEl, chartMeta);
      chartImgHtml = `<img src="${pngUrl}" alt="${escapeHtml(chartMeta.title)}" class="chart-img" />`;
    } catch {
      chartImgHtml = `<p class="muted">Chart image could not be embedded; export PNG separately.</p>`;
    }
  }

  const studyNotes = readSavedStudyNotes();
  const generatedAt = new Date().toLocaleString();
  const unit = result.unitMeta;

  const warningsHtml =
    result.warnings.length > 0
      ? `<section class="box warn">
          <h3>Active Data Quality &amp; Scope Warnings</h3>
          <ul>${result.warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join("")}</ul>
        </section>`
      : "";

  const studyHtml =
    studyNotes.length > 0
      ? `<section>
          <h2>Study &amp; Analysis Notebook Entries</h2>
          ${studyNotes
            .slice(0, 8)
            .map(
              (n, i) => `
            <div class="note-card">
              <h4>${i + 1}. ${escapeHtml(n.question)}</h4>
              <p class="small muted">${escapeHtml(n.selectionsSummary)}</p>
              <div class="two-col">
                <div class="sub-box"><strong>Observed Data (Verified)</strong><pre>${escapeHtml(n.observedFacts)}</pre></div>
                <div class="sub-box"><strong>User Interpretation</strong><p>${escapeHtml(n.userInterpretation ?? n.interpretation ?? "")}</p></div>
              </div>
            </div>`
            )
            .join("")}
        </section>`
      : "";

  const sampleRowsHtml = result.table.rows
    .slice(0, 20)
    .map(
      (r) => `
      <tr>
        <td>${escapeHtml(r.periodKey)}</td>
        <td>${escapeHtml(r.countryCode ?? "—")}</td>
        <td>${escapeHtml(r.geoCode)} · ${escapeHtml(r.geoLabel)}</td>
        <td>${escapeHtml(r.categories.c_resid ?? "—")}</td>
        <td class="num">${r.value === null ? "<em>null</em>" : escapeHtml(formatMetricValue(r.value, unit))}</td>
        <td>${escapeHtml([r.obsFlag, r.confStatus].filter(Boolean).join(", ") || "Clean")}</td>
      </tr>`
    )
    .join("");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(chartMeta.title)} — Analysis Report</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif; color: #0f172a; margin: 0; padding: 28px; line-height: 1.45; font-size: 12px; }
    header { border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 18px; display: flex; justify-content: space-between; gap: 16px; }
    h1 { margin: 0; font-size: 20px; }
    h2 { font-size: 14px; margin: 20px 0 8px; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; }
    h3 { font-size: 12.5px; margin: 0 0 6px; }
    h4 { font-size: 12px; margin: 0 0 4px; }
    .muted { color: #64748b; }
    .small { font-size: 11px; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 12px 0; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; background: #f8fafc; }
    .kpi .label { font-size: 10px; color: #64748b; text-transform: uppercase; }
    .kpi .val { font-size: 15px; font-weight: 700; font-family: ui-monospace, SFMono-Regular, monospace; margin-top: 2px; }
    .box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; margin: 12px 0; background: #f8fafc; }
    .warn { border-color: #f59e0b; background: #fffbeb; color: #78350f; }
    .chart-img { width: 100%; height: auto; border: 1px solid #e2e8f0; border-radius: 6px; margin: 8px 0; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 11px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 5px 6px; text-align: left; }
    th { background: #f1f5f9; font-weight: 600; }
    td.num { text-align: right; font-family: ui-monospace, monospace; }
    .note-card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; margin-bottom: 10px; break-inside: avoid; }
    .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 6px; }
    .sub-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 4px; padding: 6px 8px; }
    pre { margin: 4px 0 0; white-space: pre-wrap; font-family: ui-monospace, monospace; font-size: 10px; }
    .print-bar { margin-bottom: 16px; display: flex; gap: 8px; }
    .print-bar button { padding: 8px 14px; border-radius: 6px; border: 1px solid #0f172a; background: #0f172a; color: #fff; font-size: 12px; font-weight: 600; cursor: pointer; }
    @media print { .print-bar { display: none; } body { padding: 0; } }
  </style>
</head>
<body>
  <div class="print-bar">
    <button onclick="window.print()">Print / Save as PDF</button>
  </div>

  <header>
    <div>
      <h1>EU Regional Tourism Analysis Report</h1>
      <div class="muted">${escapeHtml(qualityReport.datasetTitle)} (${escapeHtml(qualityReport.structureId ?? qualityReport.sourceFileName)})</div>
    </div>
    <div style="text-align:right" class="small muted">
      <div>Generated: ${escapeHtml(generatedAt)}</div>
      <div>Visualization Idiom: <strong>${escapeHtml(activeIdiom)}</strong></div>
      <div>Session Privacy: Ephemeral Cache Only (No DB)</div>
    </div>
  </header>

  <section class="box">
    <h3>Active Analysis Configuration &amp; Aggregation Disclosure</h3>
    <div><strong>Measure:</strong> ${escapeHtml(unit.label)} (${escapeHtml(unit.code)} — ${escapeHtml(unit.scaleType)}, ${unit.isAdditiveAcrossParts ? "additive" : "non-additive"})</div>
    <div><strong>Geography:</strong> Countries [${escapeHtml(query.countries.join(", ") || "All")}] · Level NUTS ${query.nutsLevel} · Regions [${escapeHtml(query.regions.join(", ") || "All")}]</div>
    <div><strong>Time &amp; Residence:</strong> Years [${escapeHtml(query.years.join(", "))}] · Months [${escapeHtml(query.months.join(", "))}] · Residence [${escapeHtml(query.cResid)}]</div>
    <div><strong>Aggregation:</strong> ${escapeHtml(result.aggregation.label)} — ${escapeHtml(result.aggregation.explanation)}</div>
    <div><strong>NUTS Geography Provenance:</strong> ${escapeHtml(qualityReport.geoValidation.inferredVintageNote)}</div>
  </section>

  <section class="kpis">
    <div class="kpi"><div class="label">Observed / Matching</div><div class="val">${result.summary.observedRows.toLocaleString("en-US")} / ${result.summary.totalMatchingRows.toLocaleString("en-US")}</div></div>
    <div class="kpi"><div class="label">Observed Mean</div><div class="val">${escapeHtml(formatMetricValue(result.summary.mean, unit))}</div></div>
    <div class="kpi"><div class="label">Missing / Confidential</div><div class="val">${result.summary.missingRows.toLocaleString("en-US")} (${result.summary.confidentialRows} C)</div></div>
    <div class="kpi"><div class="label">True Zeros / Flagged</div><div class="val">${result.summary.trueZeroRows} zero · ${result.summary.estimatedRows + result.summary.lowReliabilityRows} flag</div></div>
  </section>

  ${warningsHtml}

  <section>
    <h2>Visualization Output</h2>
    ${chartImgHtml}
  </section>

  ${studyHtml}

  <section>
    <h2>Sample of Filtered Canonical Observations (Showing up to 20 of ${result.table.totalRows.toLocaleString("en-US")})</h2>
    <table>
      <thead><tr><th>Period</th><th>Country</th><th>Region</th><th>Residence</th><th style="text-align:right">${escapeHtml(unit.shortLabel)}</th><th>Flags</th></tr></thead>
      <tbody>${sampleRowsHtml}</tbody>
    </table>
  </section>
</body>
</html>`;

  const win = window.open("", "_blank", "width=1024,height=800");
  if (!win) {
    throw new Error("Pop-up blocked by browser. Allow pop-ups to open the printable PDF report.");
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => {
    win.print();
  }, 350);
}
