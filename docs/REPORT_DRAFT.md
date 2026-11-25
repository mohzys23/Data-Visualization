# University Project Report Draft — EU Regional Tourism Data Explorer

> **Note:** Every dataset metric, geographic count, architecture detail, and verification result in this draft is grounded directly in the inspected Eurostat dataset (`tour_occ_nin2m_linear_2_0.csv`) and the implemented codebase.

---

## 1. Introduction

### 1.1 Context and Motivation
Tourism is a highly seasonal and geographically uneven economic sector across Europe. National totals often conceal sharp intra-country contrasts — for example, coastal summer concentration versus year-round urban destinations, or differing shares of domestic versus international visitors. Eurostat publishes harmonised regional tourism statistics using the **NUTS** (*Nomenclature of Territorial Units for Statistics*) classification, enabling cross-border regional comparisons across EU Member States, EFTA nations, and candidate countries.

However, raw Eurostat SDMX-CSV 2.0 downloads present substantial barriers to direct exploration:
- **Scale and verbosity:** `tour_occ_nin2m_linear_2_0.csv` contains **587,590 rows × 23 columns** (**213.5 MB**), largely bloated by repeated descriptive strings.
- **Semantic hazards:** Five mutually incompatible units (`NR`, `P_THAB`, `P_KM2`, `PC_TOT`, `PCH_PRE`), overlapping totals (`c_resid = TOTAL` alongside `DOM` and `FOR`; `month = TOTAL` alongside `M01`–`M12`), and mixed statistical flags (`e`, `u`, `C`) make naive aggregation error-prone.
- **Geographic vintage drift:** The dataset does not declare a single NUTS vintage in its headers and actually mixes **NUTS 2024** codes (`821`) with **NUTS 2021** legacy codes (`5`) — including an overlapping transition year in the Netherlands (`2023`) — plus a non-NUTS supranational aggregate (`EU27_2020`).

### 1.2 Project Goals
This project designs, engineers, and validates a full-stack, interactive web application — the **EU Regional Tourism Data Explorer** — that:
1. Supports dynamic, multi-country European regional exploration across **35 countries** and all represented **NUTS 0–3** statistical levels without hardcoding any country or region.
2. Enforces transparent data quality, NUTS vintage matching, and honest handling of missing/confidential observations versus genuine zero values.
3. Implements user-directed analysis with coordinated **D3.js** visualizations guided by algorithmic idiom-suitability rules.
4. Decouples data ingestion, validation, column mapping, transformation, and visualization into a reusable 5-layer architecture deployable as a single Next.js application on Vercel.

---

## 2. Requirements Gathering

### 2.1 End-Users
The system serves three primary user profiles:
1. **Tourism & Regional Policy Researchers:** Need to compare seasonal curves, tourism intensity (`P_THAB`, `P_KM2`), and domestic/foreign visitor splits across European regions while verifying data reliability (`e`, `u`) and confidentiality (`C`) gaps.
2. **University Students & Data Visualization Instructors:** Need a transparent analytical workbench that exposes pipeline transformations, visual encoding choices, additivity constraints, and reproducible study notes separating observed facts from personal interpretation.
3. **Public-Sector / Destination Analysts:** Need to filter specific regions and years, inspect exact raw observations, and export cleaned subsets as RFC 4180 CSV files for downstream reporting.

### 2.2 Data Modeling

#### Source Dataset Audit (`tour_occ_nin2m_linear_2_0.csv`)
- **Eurostat Dataflow:** `ESTAT:TOUR_OCC_NIN2M(1.0)` — *Nights spent at tourist accommodation establishments by month and NUTS 2 region (from 2020 onwards)*.
- **Dimensions:** `587,590` observation rows × `23` columns (`213,507,079` bytes, UTF-8 no BOM, CRLF).
- **Dataset Type (Munzner Abstraction):** **Multidimensional Temporal Table + Geographic Tree** (4-level NUTS hierarchy `0 → 1 → 2 → 3`, plus 1 supranational aggregate `EU27_2020`).

#### Attribute Classification
| Field | Role & Scale Type | Cardinality / Domain | Key Semantic Constraint |
|---|---|---|---|
| `geo` | Categorical hierarchical key | `827` codes (`35` NUTS 0, `101` NUTS 1, `274` NUTS 2, `416` NUTS 3, `1` `EU27_2020`) | `821` match GISCO NUTS 2024; `5` match NUTS 2021 only (`NL31/33`, `PT16/17/18`); NUTS 3 appears only in 2024–2025 for 19 countries |
| `TIME_PERIOD` | Ordered temporal key (Year) | `6` values (`2020`–`2025`) | Country coverage gaps (`CH`/`CY` from 2021; `ME` from 2022; `IS` missing 2024; `MK` missing 2025) |
| `month` | Ordered cyclic temporal key | `13` values (`M01`–`M12`, `TOTAL`) | `TOTAL` must never be combined with monthly `M01`–`M12` |
| `c_resid` | Categorical dimension | `3` values (`TOTAL`, `DOM`, `FOR`) | `TOTAL` overlaps `DOM` + `FOR`; must not be summed together |
| `unit` | Categorical measure selector | `5` values (`NR`, `P_THAB`, `P_KM2`, `PC_TOT`, `PCH_PRE`) | Mutually incompatible; only `NR` is additive across places, months, and `DOM+FOR` parts |
| `OBS_VALUE` | Quantitative (`ratio` or `interval`) | `576,724` numeric, `10,866` empty (`null`), `926` true zeros (`0`), `24,151` negative (`PCH_PRE`) | Empty = confidential (`10,336` `C`) or low reliability (`530` `u`); never zero |
| `OBS_FLAG` | Categorical quality flag | `e` (`9,289` estimated), `u` (`1,184` low reliability) | Preserved and filterable; never silently dropped |
| `CONF_STATUS` | Categorical confidentiality flag | `C` (`10,336` confidential, all null `OBS_VALUE`) | Rendered as explicit breaks/gaps |

#### Verified Data Quality Anomalies
- **Zero duplicate keys** on `(freq, c_resid, nace_r2, month, unit, geo, TIME_PERIOD)` and **zero unparseable numbers**.
- **Two 100% empty placeholder columns** (`Time`, `Observation value`) and **five constant columns** (`STRUCTURE`, `STRUCTURE_ID`, `STRUCTURE_NAME`, `freq='A'`, `nace_r2='I551-I553'`).
- **Netherlands 2023 vintage overlap:** Both NUTS 2021 (`NL31`, `NL33`: 2020–2023) and NUTS 2024 (`NL35`, `NL36`: 2023–2025) appear simultaneously in `2023`.
- **Published total rounding:** In `NR`, `76 / 9,389` complete annual series differ by `1–2` nights between `month=TOTAL` and `sum(M01..M12)`, and `132 / 40,426` residence triples differ by `1` night between `TOTAL` and `DOM+FOR`.
- **COVID-19 `PCH_PRE` extreme rebounds:** `121` rows exceed `+5,000%` (maximum `+100,869.12%` in `BE35`, Apr 2021, `DOM`) due to near-zero spring 2020 lockdown baselines.

#### Six Explicit Data Representations
The system maintains strict separation across six representations:
1. **Original Source** (untouched raw CSV metadata & raw cell strings)
2. **Parsed Records** (BOM-stripped, trimmed headers, preserved raw values)
3. **Validated Records & Pre-Cleaning Quality Report** (schema, numeric, time, duplicate, flag, and GISCO NUTS checks)
4. **Cleaned Canonical Observations** (`CanonicalObservation[]`, role-based and dataset-agnostic)
5. **Filtered View** (active user slice + summary statistics + contextual warnings)
6. **Aggregated / Direct Visualization Series** (`ChartLineSeries`, `ComparativeBarItem`, `BreakdownBarGroup`, with disclosed aggregation method)

### 2.3 Task Modeling (`{action, target}` Pairs)
Using Munzner's task abstraction taxonomy, the application supports eight concrete tasks grounded in what the dataset genuinely provides:

| ID | Task (`{action, target}`) | Analytical Question Supported |
|---|---|---|
| **T1** | `{summarize, attributes}` & `{identify, anomalies}` | What does the dataset cover, which NUTS vintages match, and where are missing, confidential, or flagged values? |
| **T2** | `{browse, geographic hierarchy}` | Which countries and NUTS 0–3 statistical regions exist in the data, and how do I scope my study set? |
| **T3** | `{discover, trends}` | How do monthly tourism nights evolve across seasons and years (2020–2025) for selected regions? |
| **T4** | `{compare, trajectories}` | How do seasonal peaks and recovery speeds differ across regions in multiple European countries? |
| **T5** | `{identify, missingness & outliers}` | Which months are genuinely zero (`0`) versus confidentially suppressed (`C`), estimated (`e`), or extreme COVID rebounds? |
| **T6** | `{lookup, individual values}` & `{export, subset}` | What are the exact underlying canonical records and raw CSV flags, and how do I export this cleaned slice? |
| **T7** | `{compare, categorical breakdowns}` | How do Domestic (`DOM`) versus Foreign (`FOR`) stays compare across regions or years under valid additivity rules? |
| **T8** | `{record, findings}` | How can I log my research question, active filters, verified observed facts, and separate interpretation for my report? |

---

## 3. Design

### 3.1 Visualization Design
Every idiom is built directly with **D3.js** (scales, axes, SVG path/bar/symbol generators, and formatting) and gated by an explicit **Visualization Suitability Engine** (`evaluateVisualizationSuitability`):

1. **D3 Monthly Line Chart (`D3MonthlyLineChart.tsx`) — Primary Idiom**
   - *Marks & Channels:* Connected line marks (`d3.line().defined()`) on aligned vertical position (`d3.scaleLinear`, quantitative measure) × horizontal position (`d3.scaleUtc`, ordered `YYYY-MM` time); categorical colorblind-safe Okabe-Ito/high-contrast hue for series identity.
   - *Honest Missingness & Quality Encoding:* Null/confidential points break the line visibly and render red (`C`) or amber (missing) ticks along the bottom axis; true observed zeros render as hollow diamonds on the `0` baseline; flagged `e`/`u` observations render as white-filled rings (dashed stroke for `u`).
   - *Suitability:* Recommended whenever ≥ 2 monthly periods (`M01`–`M12`) are active; disabled if only annual `TOTAL` or 1 month is selected.
2. **D3 Comparative Bar Chart (`D3ComparativeBarChart.tsx`)**
   - *Marks & Channels:* Horizontal bar marks using aligned length from a common `0` baseline (diverging left in crimson for negative `PCH_PRE`, right in blue for positive values, amber for legacy NUTS 2021 codes). Suppressed items render explicit text labels (`Suppressed (Confidential C)`) rather than zero-width bars.
   - *Aggregation Disclosure:* Uses published `TOTAL` when `TOTAL` is selected, additive sum over selected months for `NR`/`P_THAB`/`P_KM2`, and arithmetic mean for non-additive `PC_TOT`/`PCH_PRE`, clearly disclosed above the chart.
3. **D3 Grouped & Stacked Bar Charts (`D3BreakdownBarChart.tsx`)**
   - *Marks & Channels:* Nested `d3.scaleBand` (Grouped) or `d3.stack()` (Stacked) with distinct hues for `DOM` vs. `FOR` (or years).
   - *Additivity Gating:* Stacked Bars are **strictly enabled only when `unit === "NR"` and comparison mode is not `years`**. Selecting `PC_TOT`, `P_THAB`, `P_KM2`, or `PCH_PRE` disables Stacked Bars and displays the exact methodological reason.
4. **Choropleth Map (Explicitly Deferred)**
   - Disabled in Version 1 with a transparent tooltip explaining that GISCO NUTS 2024 + NUTS 2021 boundary GeoJSON geometries are not yet bundled and rendering mixed-vintage codes on mismatched polygons would mislead users.

### 3.2 Interaction Design
Following Shneiderman's *Overview first, zoom and filter, then details-on-demand* paradigm:
- **Dynamic Query Controls:** Left sidebar updates KPIs, suitability badges, D3 charts, warnings, and paginated table in sync via debounced API queries (`120 ms` with `AbortController`).
- **Dependent Cascading Selectors:** Changing countries prunes and updates available regions; changing NUTS level updates available regions and surfaces an inline statistical-unit explanation.
- **Coordinated Multiple Views:** Clicking a line point, bar, legend pill, or table row highlights that region across charts and the table and opens the **Details-on-Demand Inspector** displaying raw CSV cell text, NUTS vintage match, and Eurostat flags.
- **Interactive Hover & Focus+Context:** Vertical bisector crosshair tooltip on the line chart; legend hover dims non-focused series; individual series can be temporarily hidden/shown without altering filters.
- **Exploratory Study Workflow:** Users capture any view into the **Study & Analysis Record**, which freezes exact verified observed statistics separately from user-authored interpretation and exports Markdown.

### 3.3 Architectural and Technological Choices
- **Framework:** Next.js 15 App Router + React 19 + TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`) + Tailwind CSS v4.
- **Visualization:** D3.js (`d3` v7) directly in client SVG components with responsive `ResizeObserver` sizing.
- **Parsing & Validation:** `papaparse` (RFC 4180 CSV parsing & unparsing) + `zod` (runtime schema validation for API requests and column mappings).
- **Testing:** Vitest (`tests/pipeline.test.ts` and `tests/bundledDataset.test.ts`).
- **Reusable 5-Layer Architecture:**
  1. *Data Ingestion* (`src/lib/pipeline/csvParser.ts`)
  2. *Validation* (`src/lib/pipeline/validatorAndCleaner.ts`)
  3. *Data Mapping* (`src/lib/pipeline/mapping.ts` — `DatasetColumnMapping` adapter decoupling Eurostat column names from canonical roles)
  4. *Transformation* (`src/lib/pipeline/filterAndAggregate.ts`)
  5. *Visualization* (`src/components/charts/` — consumes only canonical types)
- **Vercel Single-App Deployment Strategy:** Because Vercel Serverless Functions enforce a **4.5 MB request body limit** and **250 MB bundle limit**, `scripts/prepare-data.mjs` compresses the `213.5 MB` raw CSV into a **lossless 3.02 MB gzipped projection + 28 KB metadata dictionary** (retaining all `587,590` rows and flags), traced via `outputFileTracingIncludes` in `next.config.ts`. Custom server uploads are capped honestly at `4.0 MB` with clear error reporting (`HTTP 413`).

### 3.4 Algorithm Engineering
1. **Lossless Columnar Dictionary Compression (`scripts/prepare-data.mjs`):** Streams the `203.62 MiB` raw CSV line-by-line in constant memory (`readline`), extracts low-cardinality code→label dictionaries into JSON (`28 KB`), and writes a gzip-level-9 code projection (`3.02 MB`), achieving a **67× compression ratio** with zero information loss.
2. **Two-Pass Validation & Composite-Key Duplicate Detection (`validatorAndCleaner.ts`):** Pass 1 profiles columns and aggregates `(geoCode, sourceLabel, years, rowCount)` for O(G) GISCO catalog matching (`G = 827`). Pass 2 validates strict numeric regex + temporal formats (`YYYY` + `M01..M12|TOTAL` or `YYYY-MM`) and checks composite-key uniqueness across all declared key dimensions in O(N) using a hash `Set`, ensuring rows differing on `unit` or `c_resid` are never misclassified as duplicates.
3. **NUTS Vintage Overlap Detection (`nutsCatalog.ts`):** Cross-indexes codes present only in NUTS 2024 against codes present only in NUTS 2021 by `(countryCode, year)` in O(G · Y), automatically detecting boundary transition overlaps (e.g., Netherlands `2023`: `NL31/33` vs. `NL35/36`).
4. **Honest Temporal Series Alignment & Bisector Hover (`filterAndAggregate.ts`, `D3MonthlyLineChart.tsx`):** Constructs the ordered union of active `YYYY-MM` periods and projects each series onto that grid in O(S · P) with explicit `null` entries for absent months, paired with `d3.bisector` O(log P) nearest-month lookup during interactive hover.

---

## 4. Realization

### 4.1 Implementation Summary
All planned Version 1 components are implemented and verified:
- **Geography artifacts:** `data/geography/nuts-2024.json` (`1,971` entries) and `data/geography/nuts-2021.json` (`2,010` entries) fetched directly from Eurostat GISCO.
- **Processed dataset:** `data/processed/tour_occ_nin2m.compact.csv.gz` (`3.02 MB`, `587,590` rows) and `tour_occ_nin2m.meta.json`.
- **Backend Route Handlers:** `/api/dataset/overview`, `/api/dataset/query`, `/api/dataset/upload`, `/api/dataset/export`.
- **Frontend Workbench:** Responsive two-column explorer with searchable multi-select filters, suitability-gated D3 charts, Details-on-Demand inspector, coordinated paginated table, Data Quality & NUTS audit tab, InfoVis Concept Guide tab, and Study Notebook tab.

### 4.2 Automated Verification Results
- **TypeScript (`npm run typecheck`):** Passed with `0` errors under `strict: true` and `noUncheckedIndexedAccess: true`.
- **ESLint (`npm run lint`):** Passed with `0` errors and `0` warnings.
- **Vitest (`npm test`):** `14 / 14` tests passed across 2 suites:
  - `tests/pipeline.test.ts` (`12` unit tests): BOM/header trimming, strict numeric parsing (`null` vs. `0` vs. invalid), time parsing (`YYYY`+`month` and `YYYY-MM`), GISCO NUTS 2024/2021/manual/unmatched matching, NL 2023 overlap detection, missing-column rejection, duplicate detection, status/confidentiality flag preservation, suitability gating (`NR` vs. `PCH_PRE`), and CSV export preserving empty cells for `null`.
  - `tests/bundledDataset.test.ts` (`2` integration tests): verifies all `587,590` real Eurostat rows, exact counts (`10,866` missing, `10,336` `C`, `9,289` `e`, `1,184` `u`, `926` true zeros, `827` geos: `821` NUTS 2024 + `5` NUTS 2021 + `1` `EU27_2020`, `35` countries), and multi-country NUTS 2 query execution (`DE`, `ES`, `FR`, `IT`) in `34 ms`.
- **Production Build (`npm run build`):** Compiled cleanly (`next build` succeeded, `8/8` static assets + 4 dynamic API routes).

### 4.3 Evidence & Live Demonstration Checklist (Oral Exam)
1. **Multi-country default view:** Open the app and show Germany, Spain, France, and Italy NUTS 2 monthly curves updating dynamically as countries/regions change.
2. **Honest missingness vs. true zero:** Select a region with confidential (`C`) months or 2020 true zeros and demonstrate broken line segments + bottom red ticks vs. hollow zero diamonds.
3. **Additivity gating:** Switch Measure from `NR` to `P_THAB` or `PCH_PRE` and demonstrate that **Stacked Bar Chart** disables automatically with an explicit explanation.
4. **NUTS vintage transparency:** Open the **Data Quality & GISCO NUTS Audit** tab to show the `821` NUTS 2024 / `5` NUTS 2021 legacy / `1` `EU27_2020` breakdown and the **Netherlands 2023 overlap warning**.
5. **Study Notebook & CSV Export:** Click a chart point to trigger Details-on-Demand, export the filtered CSV, and save a Study Record snapshot demonstrating Observed Data separated from User Interpretation.
