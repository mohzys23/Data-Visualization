# Information Visualization Learning & Design Decision Record

This living record connects every major implemented feature of the **EU Regional Tourism Data Explorer** to Information Visualization theory (Munzner's Nested Model & What–Why–How framework) and grounds every claim strictly in the actual codebase and audited Eurostat dataset (`ESTAT:TOUR_OCC_NIN2M(1.0)`).

---

## Feature 1: Pre-Cleaning Data Quality & GISCO NUTS Vintage Audit

- **Implementation:** `src/lib/pipeline/validatorAndCleaner.ts`, `src/lib/geography/nutsCatalog.ts`, `src/components/explorer/DataQualityPanel.tsx`
- **User & Information Need:** A student, policy researcher, or analyst needs to verify dataset completeness, geographic code validity, and suppression flags *before* trusting visual patterns.
- **Munzner Task (`{action, target}`):** `{summarize, attributes}` and `{identify, anomalies}`.
- **Dataset & Attribute Types:**
  - Dataset: Multidimensional temporal table (`587,590` items × `23` raw columns) joined to a 4-level hierarchical tree (NUTS `0 → 1 → 2 → 3`).
  - Attributes: Categorical codes (`geo`, `unit`, `c_resid`, `OBS_FLAG`, `CONF_STATUS`), Ordered temporal keys (`TIME_PERIOD`, `month`), Quantitative measure (`OBS_VALUE`), and Metadata provenance (`declaredVintage`, `matchedVintage`).
- **Transformation / Pipeline Integrity:** Separates *Original → Parsed → Validated → Cleaned* representations. Preserves `10,866` missing cells as `null` (`10,336` confidential `C`, `530` low reliability `u`), distinguishes `926` genuine observed zeros (`0`), verifies `0` duplicate composite keys across `(freq, c_resid, nace_r2, month, unit, geo, TIME_PERIOD)`, and detects the Netherlands 2023 NUTS 2021 (`NL31/33`) vs. NUTS 2024 (`NL35/36`) overlap.
- **Visual Marks & Channels:** Structured KPI summary cards, tabular breakdown counts, and color-coded status pills (semantic color hue: red = confidential/unmatched/overlap risk, amber = legacy NUTS 2021 or `e`/`u` flags, green = NUTS 2024 primary match).
- **Limitations / Misleading Interpretations Avoided:** Prevents analysts from mistaking suppressed confidential months for zero tourism activity, assuming the CSV declares a single NUTS vintage, or summing overlapping NL 2021 + 2024 codes in 2023.

---

## Feature 2: Dynamic Country → NUTS Level → Region Hierarchical Selectors

- **Implementation:** `src/components/explorer/SearchableMultiSelect.tsx`, `src/components/explorer/TourismExplorerApp.tsx`, `src/lib/pipeline/validatorAndCleaner.ts` (`buildDimensionCatalog`)
- **User & Information Need:** Users must dynamically scope an analysis to any subset of the 35 European countries and their available NUTS statistical regions without being locked to a single country.
- **Munzner Task (`{action, target}`):** `{browse, hierarchy}` and `{lookup, geographic subset}`.
- **Dataset & Attribute Types:** Hierarchical categorical keys (`countryCode` → `nutsLevel` → `geoCode`) paired with human-readable labels (`displayName`) and availability metadata (`availableYears`, `matchStatus`).
- **Transformation:** `buildDimensionCatalog()` derives countries, levels, and regions strictly from observations present in the loaded dataset, enriched with official GISCO NUTS 2024 + 2021 parent-child names. Selecting countries cascades to filter available regions; changing NUTS level resets region picks cleanly to valid codes at that level.
- **Interaction Operations:** Dynamic query filtering, incremental text search, batch Select All / Clear, and visible selection counters (`selected / total`).
- **Limitations / Misleading Interpretations Avoided:** Inline NUTS statistical-unit explanations prevent users from equating NUTS 2 regions with uniform political states/provinces or expecting NUTS 3 coverage before 2024 (only 19 countries report NUTS 3 in 2024–2025).

---

## Feature 3: D3 Multi-Series Monthly Line Chart (Primary Visualization)

- **Implementation:** `src/components/charts/D3MonthlyLineChart.tsx`, `src/lib/pipeline/filterAndAggregate.ts` (`buildMonthlyLineChartData`)
- **User & Information Need:** Explore seasonal tourism cycles (winter vs. summer peaks), post-COVID recovery trajectories (2020–2025), and multi-region comparisons over ordered months.
- **Munzner Task (`{action, target}`):** `{discover, trends}` and `{compare, trajectories}`.
- **Dataset & Attribute Types:**
  - X-axis: Ordered temporal key (`YYYY-MM`, mapped via `d3.scaleUtc`).
  - Y-axis: Quantitative ratio (`NR`, `P_THAB`, `P_KM2`, `PC_TOT`) or interval diverging (`PCH_PRE`) measure mapped via `d3.scaleLinear`.
  - Series key: Categorical region (`geoCode`) or `(geoCode, c_resid)` pair.
  - Quality attributes: Categorical (`obsFlag`, `confStatus`, `isTrueZero`).
- **Transformation / Aggregation:** Excludes annual `TOTAL` rows from monthly series to prevent total-vs-month spikes. Plots **Direct Monthly Observations** (no re-aggregation). Inserts explicit `null` points for every missing or suppressed month in the active period span.
- **Visual Marks & Channels:**
  - **Connection / Line mark** (`d3.line().defined(p => p.value !== null)`): vertical position encodes quantitative value (highest perceptual accuracy per Cleveland & McGill); horizontal position encodes ordered time; distinct colorblind-safe hue encodes region/series identity.
  - **Point / Glyph marks for data honesty**: hollow diamond on the `0` baseline encodes genuine observed zero (`isTrueZero`); white-filled circle (solid border for `e`, dashed for `u`) encodes flagged values; red/amber bottom tick mark encodes confidential (`C`) or missing months where the line breaks.
- **Why Idiom Is Appropriate:** Line marks imply continuity across ordered time intervals and make seasonal phase shifts, slopes, and multi-year recovery curves immediately legible while breaking cleanly where observations are absent.
- **Interaction Operations:** Hover crosshair + multi-series tooltip (details-on-demand), legend hover highlight (focus+context dimming), legend show/hide toggle, and click-to-inspect coordinating with the Details-on-Demand panel and Filtered Records Table.
- **Limitations / Misleading Interpretations Avoided:**
  - *Line clutter*: warns automatically when > 10 series are active.
  - *Scale compression*: comparing mega-regions (e.g., `FR10` Île-de-France) with tiny regions on raw `NR` compresses smaller series; users can switch Measure to `P_THAB` (per 1,000 inhabitants) or `P_KM2` (per km²) for normalized comparisons.
  - *COVID-19 `PCH_PRE` spikes*: warns when `% change` exceeds `+1,000%` (e.g., April 2021 rebound from near-zero April 2020 lockdowns).

---

## Feature 4: D3 Comparative Bar Chart & Additivity-Gated Grouped/Stacked Bar Charts

- **Implementation:** `src/components/charts/D3ComparativeBarChart.tsx`, `src/components/charts/D3BreakdownBarChart.tsx`, `src/lib/pipeline/filterAndAggregate.ts` (`evaluateVisualizationSuitability`)
- **User & Information Need:** Compare magnitudes across selected regions, compare years side-by-side, or inspect Domestic (`DOM`) vs. Foreign (`FOR`) composition.
- **Munzner Task (`{action, target}`):** `{compare, values}` and `{compare, part-to-whole / categorical breakdowns}`.
- **Transformation / Aggregation:**
  - Comparative Bars: uses published annual `TOTAL` when only `TOTAL` is selected; sums selected months *only* when `unitMeta.isAdditiveAcrossMonths` is true (`NR`, `P_THAB`, `P_KM2`), and falls back to disclosed monthly mean for non-additive rates (`PC_TOT`, `PCH_PRE`).
  - Breakdown Bars: splits `DOM` vs. `FOR` (excluding `TOTAL` to prevent double-counting).
  - **Algorithmic Suitability Gating:** `evaluateVisualizationSuitability()` enables **Stacked Bars** *only* when `unitMeta.isAdditiveAcrossParts === true` (`NR`) and comparison mode is not `years`. For `PC_TOT`, `P_THAB`, `P_KM2`, and `PCH_PRE`, Stacked Bars are disabled with a plain-language academic explanation.
- **Visual Marks & Channels:** Horizontal or vertical **Line/Bar marks** encoding quantitative magnitude via aligned length on a common `0` baseline (diverging left/right in crimson vs. blue for negative vs. positive `PCH_PRE`); categorical hue encodes `DOM` vs. `FOR` or legacy NUTS 2021 status.
- **Limitations / Misleading Interpretations Avoided:** Prevents stacking percentages or growth rates, prevents silent zero-height bars for suppressed regions (rendered as explicit `"Suppressed (Confidential C)"` text), and caps display bars for readability with a clear disclosure.

---

## Feature 5: Coordinated Details-on-Demand, Table Export & Study Notebook

- **Implementation:** `src/components/explorer/RecordsTable.tsx`, `src/components/explorer/StudyNotebook.tsx`, `src/app/api/dataset/export/route.ts`
- **User & Information Need:** Verify exact numeric values, raw Eurostat flags, and NUTS provenance behind any visual pattern; export filtered slices; and document exploratory findings for the academic report.
- **Munzner Task (`{action, target}`):** `{lookup, individual values}`, `{derive/export, subset}`, and `{record, findings}`.
- **Interaction Paradigm:** Coordinated multiple views (Brushing & Linking / Selection Synchronization) plus Details-on-Demand following Shneiderman's Visual Information-Seeking Mantra (*Overview first, zoom and filter, then details-on-demand*).
- **Epistemic Integrity in Study Notebook:** Auto-populates **Observed Data** strictly from verified query summaries (min, max, mean, missing/confidential/flag counts, active warnings) while keeping **User Interpretation** in a separate user-authored box — preventing fabricated or unsupported conclusions.
