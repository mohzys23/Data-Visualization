"use client";

import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Check,
  Copy,
  Download,
  FileText,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type {
  DataQualityReport,
  DatasetColumnMapping,
  DimensionCatalog,
  ExplorerQuery,
  ExplorerQueryResponse,
  VisualizationIdiom,
} from "@/lib/types/data";
import { formatMetricValue } from "@/components/charts/chartUtils";
import { triggerDownload } from "@/lib/export/chartExport";
import {
  buildDefaultReportDraft,
  renderReportHtml,
  renderReportText,
  type EditableReportDraft,
  type StudyNoteInput,
} from "@/lib/report/generateReport";

interface StudyNotebookProps {
  query: ExplorerQuery;
  activeIdiom: VisualizationIdiom;
  result: ExplorerQueryResponse | null;
  qualityReport: DataQualityReport;
  mapping: DatasetColumnMapping;
  dimensions: DimensionCatalog;
  lastChartSvg: string | null;
  draft: EditableReportDraft;
  onChangeDraft: (next: EditableReportDraft) => void;
  onResetDraft: () => void;
}

const STORAGE_KEY = "eu-regional-notes-v1";

/**
 * Editable Report Builder & Analysis Notes.
 * Users can customize the report title, author, summary, methodology, and findings
 * directly in the UI before exporting as PDF, HTML (+ embedded chart), Word (.doc), or Plain Text (.txt).
 */
export function StudyNotebook({
  query,
  activeIdiom,
  result,
  qualityReport,
  mapping,
  dimensions,
  lastChartSvg,
  draft,
  onChangeDraft,
  onResetDraft,
}: StudyNotebookProps) {
  const [notes, setNotes] = useState<StudyNoteInput[]>([]);
  const [question, setQuestion] = useState("");
  const [interpretation, setInterpretation] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) setNotes(JSON.parse(saved) as StudyNoteInput[]);
    } catch {
      // Ignore storage unavailable errors
    }
  }, []);

  const persist = (next: StudyNoteInput[]) => {
    setNotes(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  const buildSnapshot = () => {
    const filterSnapshot = [
      `Countries: ${query.countries.length > 0 ? query.countries.join(", ") : "All"}`,
      `NUTS ${query.nutsLevel}`,
      `Regions: ${query.regions.length > 0 ? query.regions.join(", ") : "All at level"}`,
      `Years: ${query.years.join(", ")}`,
      `Unit: ${query.unit}`,
      `Residence: ${query.cResid}`,
      `Mode: ${query.comparisonMode}`,
    ].join(" | ");

    if (!result) {
      return { filterSnapshot, observedFacts: "No query result loaded." };
    }

    const s = result.summary;
    const facts = [
      `${s.totalMatchingRows.toLocaleString("en-US")} matching rows (${s.observedRows.toLocaleString("en-US")} observed, ${s.missingRows.toLocaleString("en-US")} missing/null, ${s.trueZeroRows} true zeros).`,
      `Range: min ${formatMetricValue(s.min, result.unitMeta)}, max ${formatMetricValue(s.max, result.unitMeta)}, mean ${formatMetricValue(s.mean, result.unitMeta)}.`,
      `Flags: ${s.estimatedRows} estimated (e), ${s.lowReliabilityRows} low reliability (u), ${s.confidentialRows} confidential (C).`,
      `Aggregation: ${result.aggregation.label} — ${result.aggregation.explanation}`,
    ];
    if (result.warnings.length > 0) {
      facts.push(`Warnings: ${result.warnings.join(" ")}`);
    }
    return { filterSnapshot, observedFacts: facts.join(" ") };
  };

  const handleSave = () => {
    if (!question.trim() && !interpretation.trim()) return;
    const { filterSnapshot, observedFacts } = buildSnapshot();
    const entry: StudyNoteInput = {
      id: `${Date.now()}`,
      createdAt: new Date().toISOString(),
      question: question.trim() || "Analysis observation",
      visualization: activeIdiom,
      filterSnapshot,
      observedFacts,
      userInterpretation:
        interpretation.trim() || "(Observed metrics recorded.)",
    };
    const nextNotes = [entry, ...notes];
    persist(nextNotes);
    // Also sync newly added note into the editable Findings section if user hasn't customized it away
    const freshDefault = buildDefaultReportDraft({
      qualityReport,
      mapping,
      dimensions,
      query,
      result,
      activeIdiom,
      notes: nextNotes,
      embeddedChartSvg: lastChartSvg,
    });
    onChangeDraft({ ...draft, findingsText: freshDefault.findingsText });
    setQuestion("");
    setInterpretation("");
  };

  const ctx = {
    qualityReport,
    mapping,
    dimensions,
    query,
    result,
    activeIdiom,
    notes,
    embeddedChartSvg: lastChartSvg,
  };

  // Memoise and guard against any unexpected throw during report serialization
  const reportText = useMemo(() => {
    try { return renderReportText(draft, ctx); } catch { return ""; }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, qualityReport, mapping, dimensions, query, result, activeIdiom, notes, lastChartSvg]);

  const reportHtml = useMemo(() => {
    try { return renderReportHtml(draft, ctx); } catch { return "<p>Report generation failed.</p>"; }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, qualityReport, mapping, dimensions, query, result, activeIdiom, notes, lastChartSvg]);

  const handlePrintPdf = () => {
    const win = window.open("", "_blank");
    if (!win) {
      triggerDownload(
        new Blob([reportHtml], { type: "text/html;charset=utf-8" }),
        "regional-data-report.html"
      );
      return;
    }
    win.document.write(reportHtml);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 250);
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(reportText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const live = buildSnapshot();

  return (
    <div className="space-y-6">
      {/* Editable Report Builder */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-blue-700" />
              <h2 className="text-sm font-semibold text-slate-900">Editable Report Builder</h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Edit any section below before exporting.{" "}
              {lastChartSvg
                ? "Your live chart figure will be embedded automatically in HTML, Word (.doc), and PDF exports."
                : "Select at least 1 place in Explore to embed a live chart figure."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onResetDraft}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              title="Refresh sections from active filters & dataset"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Sync from Active Data
            </button>
            <button
              type="button"
              onClick={() => void handleCopyText()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copied ? "Copied" : "Copy Text"}
            </button>
            <button
              type="button"
              onClick={() =>
                triggerDownload(
                  new Blob([reportText], { type: "text/plain;charset=utf-8" }),
                  "regional-data-report.txt"
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Text (.txt)
            </button>
            <button
              type="button"
              onClick={() =>
                triggerDownload(
                  new Blob([reportHtml], { type: "application/msword;charset=utf-8" }),
                  "regional-data-report.doc"
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Word (.doc)
            </button>
            <button
              type="button"
              onClick={() =>
                triggerDownload(
                  new Blob([reportHtml], { type: "text/html;charset=utf-8" }),
                  "regional-data-report.html"
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              HTML + Chart
            </button>
            <button
              type="button"
              onClick={handlePrintPdf}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / PDF
            </button>
          </div>
        </div>

        {/* Editable Fields */}
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-700">Report Title</span>
            <input
              type="text"
              value={draft.title}
              onChange={(e) => onChangeDraft({ ...draft, title: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-700">
              Author / Organization (optional)
            </span>
            <input
              type="text"
              value={draft.author}
              onChange={(e) => onChangeDraft({ ...draft, author: e.target.value })}
              placeholder="e.g., Jane Doe · Regional Analytics Team"
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-700">
              1. Overview &amp; Key Metrics
            </span>
            <textarea
              rows={4}
              value={draft.overviewText}
              onChange={(e) => onChangeDraft({ ...draft, overviewText: e.target.value })}
              className="w-full rounded-lg border border-slate-300 p-2.5 text-xs leading-relaxed text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-700">
              2. Data Quality &amp; Geographic Coverage
            </span>
            <textarea
              rows={4}
              value={draft.dataQualityText}
              onChange={(e) => onChangeDraft({ ...draft, dataQualityText: e.target.value })}
              className="w-full rounded-lg border border-slate-300 p-2.5 text-xs leading-relaxed text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-700">
              3. Methodology &amp; Aggregation
            </span>
            <textarea
              rows={4}
              value={draft.methodologyText}
              onChange={(e) => onChangeDraft({ ...draft, methodologyText: e.target.value })}
              className="w-full rounded-lg border border-slate-300 p-2.5 text-xs leading-relaxed text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-700">
              4. Findings &amp; Interpretation
            </span>
            <textarea
              rows={4}
              value={draft.findingsText}
              onChange={(e) => onChangeDraft({ ...draft, findingsText: e.target.value })}
              className="w-full rounded-lg border border-slate-300 p-2.5 text-xs leading-relaxed text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>
        </div>
      </section>

      {/* Capture Analysis Note */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-blue-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              Analysis Notes (Observed Data vs. Interpretation)
            </h2>
          </div>
          <button
            type="button"
            disabled={notes.length === 0}
            onClick={() =>
              triggerDownload(
                new Blob(
                  [
                    notes
                      .map(
                        (n, idx) =>
                          `Entry ${notes.length - idx}: ${n.question}\n` +
                          `Time: ${n.createdAt}\n` +
                          `Idiom: ${n.visualization}\n` +
                          `Selections: ${n.filterSnapshot}\n` +
                          `Observed Data: ${n.observedFacts}\n` +
                          `Interpretation: ${n.userInterpretation}\n`
                      )
                      .join("\n----------------------------------------\n\n"),
                  ],
                  { type: "text/plain;charset=utf-8" }
                ),
                "analysis-notes.txt"
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Export Notes (.txt)
          </button>
        </div>

        <p className="mt-1 text-xs text-slate-600">
          Log snapshots as you explore. Observed figures are captured automatically from the active
          slice so your interpretation stays distinct from raw numbers.
        </p>

        <div className="mt-4 space-y-3">
          <div>
            <label htmlFor="study-q" className="block text-xs font-semibold text-slate-700">
              Question / Comparison Focus
            </label>
            <input
              id="study-q"
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="e.g., How does August peak seasonality compare across selected regions?"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:ring-1 focus:ring-blue-600 focus:outline-none"
            />
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
            <div className="font-semibold text-slate-800">
              Auto-Captured Observed Data (Current View)
            </div>
            <div className="mt-1 font-mono text-[11px] text-slate-600">
              Idiom: {activeIdiom} · {live.filterSnapshot}
            </div>
            <p className="mt-1.5 text-slate-700">{live.observedFacts}</p>
          </div>

          <div>
            <label htmlFor="study-interp" className="block text-xs font-semibold text-slate-700">
              Your Interpretation &amp; Caveats
            </label>
            <textarea
              id="study-interp"
              rows={3}
              value={interpretation}
              onChange={(e) => setInterpretation(e.target.value)}
              placeholder="Record patterns, context, or caveats grounded in the selected slice…"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:ring-1 focus:ring-blue-600 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={handleSave}
            disabled={!question.trim() && !interpretation.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
            Save Note &amp; Add to Report
          </button>
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
          Saved Notes ({notes.length})
        </h3>
        {notes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-8 text-center text-xs text-slate-500">
            No saved notes yet.
          </div>
        ) : (
          notes.map((entry) => (
            <article
              key={entry.id}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">{entry.question}</h4>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                    {new Date(entry.createdAt).toLocaleString()} · Idiom: {entry.visualization}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => persist(notes.filter((n) => n.id !== entry.id))}
                  aria-label="Delete note"
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="mt-2 rounded bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-600">
                {entry.filterSnapshot}
              </div>
              <div className="mt-2.5 grid gap-3 md:grid-cols-2">
                <div className="rounded-lg border border-blue-100 bg-blue-50/50 p-2.5 text-xs">
                  <div className="font-semibold text-blue-900">Observed Data</div>
                  <p className="mt-1 text-slate-700">{entry.observedFacts}</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs">
                  <div className="font-semibold text-slate-900">User Interpretation</div>
                  <p className="mt-1 text-slate-700">{entry.userInterpretation}</p>
                </div>
              </div>
            </article>
          ))
        )}
      </section>
    </div>
  );
}
