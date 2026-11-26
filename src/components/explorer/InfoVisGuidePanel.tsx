"use client";

import { GraduationCap } from "lucide-react";

/**
 * Built-in visualization methodology & design reference tied strictly
 * to the implemented features in this application.
 */
export function InfoVisGuidePanel() {
  return (
    <div className="space-y-5 text-xs text-slate-700">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <GraduationCap className="h-4 w-4 text-blue-700" />
          <h2 className="text-sm font-semibold text-slate-900">
            Visualization Methodology &amp; Design Record
          </h2>
        </div>
        <p className="mt-1.5 leading-relaxed text-slate-600">
          Every chart, filter, and validation rule in this application follows standard Information
          Visualization principles (Munzner’s Nested Model of Visualization Design). Only features
          actually implemented in the live app are documented below.
        </p>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900">1. Data &amp; Attribute Modeling</h3>
          <ul className="mt-2.5 space-y-2 leading-relaxed">
            <li>
              <strong>Dataset Type:</strong> Multidimensional Temporal Table (587,590 observations)
              coupled with a 4-level Geographic Hierarchy (Eurostat NUTS—<em>Nomenclature of Territorial Units for Statistics</em>: Level 0 Country → Level 1 Major Region → Level 2 Basic Province → Level 3 Small District, plus 1
              supranational aggregate <code>EU27_2020</code>).
            </li>
            <li>
              <strong>Attribute Types:</strong>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-600">
                <li>
                  <em>Categorical (Nominal):</em> <code>geo</code>, <code>c_resid</code> (
                  <code>TOTAL</code>, <code>DOM</code>, <code>FOR</code>), <code>unit</code>,{" "}
                  <code>OBS_FLAG</code> (<code>e</code>, <code>u</code>), <code>CONF_STATUS</code> (
                  <code>C</code>).
                </li>
                <li>
                  <em>Ordered / Cyclic Temporal:</em> <code>TIME_PERIOD</code> (2020–2025) ×{" "}
                  <code>month</code> (<code>M01</code>–<code>M12</code>, separate from annual{" "}
                  <code>TOTAL</code>).
                </li>
                <li>
                  <em>Quantitative (Ratio vs. Interval):</em> <code>OBS_VALUE</code> is a ratio
                  scale for <code>NR</code>, <code>P_THAB</code>, <code>P_KM2</code>,{" "}
                  <code>PC_TOT</code>, and a diverging interval scale centered at 0% for{" "}
                  <code>PCH_PRE</code>.
                </li>
              </ul>
            </li>
          </ul>
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900">
            2. Task Abstraction (Munzner <code>{"{action, target}"}</code>)
          </h3>
          <ul className="mt-2.5 space-y-1.5 leading-relaxed text-slate-600">
            <li>
              <strong>T1:</strong> <code>{"{summarize, attributes}"}</code> &amp;{" "}
              <code>{"{identify, anomalies}"}</code> — Data Quality &amp; Geography tab.
            </li>
            <li>
              <strong>T2:</strong> <code>{"{browse, geographic hierarchy}"}</code> — Dependent
              Country → NUTS Level → Region selectors.
            </li>
            <li>
              <strong>T3:</strong> <code>{"{discover, trends}"}</code> — Monthly D3 line chart
              revealing seasonality and post-2020 recovery.
            </li>
            <li>
              <strong>T4:</strong> <code>{"{compare, trajectories / values}"}</code> — Multi-line
              and horizontal bar comparison across European regions.
            </li>
            <li>
              <strong>T5:</strong> <code>{"{identify, missingness / flags}"}</code> — Broken lines
              for confidential <code>null</code> gaps, diamonds for true <code>0</code>, rings for{" "}
              <code>e</code>/<code>u</code>.
            </li>
            <li>
              <strong>T6:</strong> <code>{"{compare, categorical breakdowns}"}</code> — Grouped &amp;
              additivity-gated Stacked bars (<code>DOM</code> vs. <code>FOR</code>).
            </li>
            <li>
              <strong>T7:</strong> <code>{"{lookup, individual values}"}</code> &amp;{" "}
              <code>{"{record, findings}"}</code> — Coordinated table, Details-on-Demand, CSV
              export, and Study Notebook.
            </li>
          </ul>
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900">
            3. Visual Marks, Channels &amp; Suitability Gating
          </h3>
          <ul className="mt-2.5 space-y-2 leading-relaxed text-slate-600">
            <li>
              <strong>Monthly Line Chart:</strong> Connection marks (line segments) + point marks.
              Position on common horizontal time axis (ordered months) and vertical quantitative
              axis (highest perceptual accuracy for continuous trends); categorical hue distinguishes
              regions/series.
            </li>
            <li>
              <strong>Comparative Bar Chart:</strong> Line/bar marks encoding magnitude by aligned
              length from a common 0 baseline (diverging left/right for negative vs. positive{" "}
              <code>PCH_PRE</code>).
            </li>
            <li>
              <strong>Grouped &amp; Stacked Bars:</strong> Stacked bars use <code>d3.stack()</code>{" "}
              and are <em>algorithmically blocked</em> whenever the selected measure is non-additive
              (<code>PC_TOT</code>, <code>P_THAB</code>, <code>P_KM2</code>, <code>PCH_PRE</code>) or
              when overlapping <code>TOTAL</code> is mixed with <code>DOM</code>/<code>FOR</code>.
            </li>
            <li>
              <strong>Why Map Is Deferred:</strong> Rendering polygons without version-matched GISCO
              NUTS 2021 + NUTS 2024 geometries would distort NL/PT boundary changes and mislead users.
            </li>
          </ul>
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900">
            4. Interaction Paradigm &amp; Misleading-Interpretation Traps
          </h3>
          <ul className="mt-2.5 space-y-2 leading-relaxed text-slate-600">
            <li>
              <strong>Shneiderman’s Mantra:</strong> Overview first (dataset scope &amp; quality
              report), zoom and filter (country/NUTS/region/time/unit/flag controls), details on
              demand (hover crosshair tooltips, click-to-inspect panel, coordinated table highlight).
            </li>
            <li>
              <strong>Missing ≠ Zero:</strong> 10,866 rows have empty <code>OBS_VALUE</code> (10,336
              confidential <code>C</code>, 530 low-reliability <code>u</code>). Drawing them at 0
              would falsely mimic pandemic lockdowns (926 genuine zeros).
            </li>
            <li>
              <strong>Boundary Overlap Trap:</strong> Netherlands reports both NUTS 2021 (
              <code>NL31/NL33</code>) and NUTS 2024 (<code>NL35/NL36</code>) in 2023; summing all NL
              NUTS 2 regions in 2023 double-counts Utrecht and Zuid-Holland.
            </li>
            <li>
              <strong>COVID-19 Base Effect:</strong> <code>PCH_PRE</code> spikes up to +100,869% in
              spring 2021 because spring 2020 lockdowns compressed the denominator near zero.
            </li>
          </ul>
        </article>
      </div>
    </div>
  );
}
