# Project Report Draft: EU Regional Tourism Data Explorer

> *Structured strictly according to the course project template: Introduction, Requirements Gathering (End-Users, Data Modeling, Task Modeling), Design (Visualization Design, Interaction Design, Architectural & Technological Choices, Algorithm Engineering), and Realization.*

---

## 1. Introduction

### 1.1 Context and Problem Statement
Tourism is one of the most spatially uneven and seasonally volatile sectors in the European economy. Eurostat publishes granular monthly statistics on nights spent at tourist accommodation establishments across European countries and statistical regions (`ESTAT:TOUR_OCC_NIN2M`). However, raw Eurostat SDMX-CSV 2.0 downloads present substantial barriers to direct exploratory analysis:
- **Scale and verbosity:** The supplied dataset (`tour_occ_nin2m_linear_2_0.csv`) contains **587,590 rows** and **23 columns** occupying **213.5 MB** on disk.
- **Statistical geography complexity:** Observations span four hierarchical NUTS levels (`NUTS 0` through `NUTS 3`) across **35 countries**, mix **NUTS 2024** codes with **5 legacy NUTS 2021 codes** (including an overlapping transition year in the Netherlands in `2023`), and include a non-NUTS supranational aggregate (`EU27_2020`).
- **Analytical traps:** The dataset bundles **five mutually incompatible units** (`NR`, `P_THAB`, `P_KM2`, `PC_TOT`, `PCH_PRE`), overlapping totals (`c_resid = TOTAL` alongside `DOM` and `FOR`; `month = TOTAL` alongside `M01–M12`), **10,866 missing/confidential observations**, **926 genuine zeros**, and extreme post-2020 COVID-19 rebound spikes (up to `+100,869.12%`).

### 1.2 Project Goals
The goal of this project is to design, implement, test, and deploy a full-stack, interactive Information Visualization web application that:
1. Supports dynamic exploration across **all 35 European countries and their available NUTS 0–3 regions** represented in the dataset (never hardcoded to a single country).
2. Preserves source integrity by validating geographic codes against official Eurostat GISCO catalogs, retaining status/confidentiality flags, and never coercing missing values to zero.
3. Empowers **user-directed analysis** through coordinated D3.js visualizations whose availability is governed by measure additivity and temporal structure.
4. Separates dataset ingestion, validation, column mapping, transformation, and visualization so compatible datasets can be integrated without rebuilding visualization components.

---

## 2. Requirements Gathering

### 2.1 End-Users
1. **University Students & InfoVis Researchers:** Need to explore European regional seasonality, compare regions across countries, inspect data quality transparently, and export verifiable evidence and study notes for academic reports.
2. **Regional Tourism & Policy Analysts:** Need to compare tourism volume (`NR`), population intensity (`P_THAB`), spatial density (`P_KM2`), shares (`PC_TOT`), and year-over-year percentage changes (`PCH_PRE`) across domestic vs. foreign visitors while avoiding double-counting or boundary-revision artifacts.

### 2.2 Data Modeling
Following Tamara Munzner's nested model and data abstraction vocabulary:
- **Dataset Types:** A **Multidimensional Temporal Table** (`587,590` items) linked by stable geographic key (`geo`) to a **4-Level Geographic Hierarchy / Tree** (`NUTS 0 → NUTS 1 → NUTS 2 → NUTS 3`), plus `1` root-level supranational aggregate (`EU27_2020`).
- **Key Attributes & Semantics (Verified from `tour_occ_nin2m_linear_2_0.csv`):**
  - `geo` (**Categorical / Hierarchical Key**, `827` distinct codes): `35` NUTS 0 countries, `101` NUTS 1, `274` NUTS 2, `416` NUTS 3 (present only in `2024–2025` for `19` countries), `1` `EU27_2020`.
  - `TIME_PERIOD` (**Ordered Temporal**, `2020–2025`) + `month` (**Cyclic Ordered**, `M01–M12` plus separate annual `TOTAL`).
  - `c_resid` (**Categorical**, `TOTAL`, `DOM`, `FOR`): guest residence.
  - `unit` (**Categorical Measure Selector**, `5` units): `NR` (ratio, additive), `P_THAB` & `P_KM2` (ratio, non-additive across places/parts), `PC_TOT` (ratio share, non-additive), `PCH_PRE` (diverging interval around `0%`, non-additive).
  - `OBS_VALUE` (**Quantitative**, `576,724` observed values, `10,866` nulls, `926` true zeros, `24,151` negative values exclusively in `PCH_PRE`).
  - `OBS_FLAG` (`e`: `9,289` estimated; `u`: `1,184` low reliability) and `CONF_STATUS` (`C`: `10,336` confidential suppressions, all null).
  - Constant scope: `freq = A`, `nace_r2 = I551-I553` (hotels, holiday/short-stay, camping/RV/trailer parks). Two SDMX placeholder columns (`Time`, `Observation value`) are 100% empty.
- **Six Explicit Data Representations:**
  1. *Original Source* (untouched raw CSV strings)
  2. *Parsed Records* (BOM-stripped, header-trimmed raw cells)
  3. *Validated Records & Pre-Cleaning Quality Report* (schema checks, duplicate composite-key checks, GISCO NUTS 2024 + 2021 matching)
  4. *Cleaned Canonical Observations* (role-based schema independent of Eurostat column names)
  5. *Filtered Selection* (active user slice + summary KPIs + warnings)
  6. *Aggregated / Direct Visualization Series* (ordered monthly line points, comparative bars, breakdown groups + explicit aggregation disclosure)

### 2.3 Task Modeling (`{action, target}` Pairs)

| Task ID | `{action, target}` | Domain Question Supported |
|---|---|---|
| **T1** | `{summarize, attributes}` & `{identify, anomalies}` | Audit dataset coverage, missing/confidential counts, flags, and NUTS 2021/2024 vintage mismatches before analysis. |
| **T2** | `{browse / lookup, geographic hierarchy}` | Select one or more European countries, choose an available NUTS level (0–3), and filter specific statistical regions. |
| **T3** | `{discover, trends}` | Examine monthly seasonal cycles and multi-year recovery trajectories (`2020–2025`) for selected regions. |
| **T4** | `{compare, trajectories}` | Compare temporal trends across multiple regions (within one country or across countries) or Domestic vs. Foreign visitors. |
| **T5** | `{identify, missingness / outliers}` | Visually separate confidential/missing gaps (`null`) from true observed zeros (`0`), estimated (`e`), low-reliability (`u`), and COVID-19 rebound spikes. |
| **T6** | `{compare, values / distributions}` | Compare aggregate magnitudes or Domestic vs. Foreign breakdowns across regions or years using bars gated by additivity. |
| **T7** | `{lookup, individual values}` & `{derive / export, subset}` | Inspect exact underlying canonical records in a coordinated table and export filtered slices to CSV. |
| **T8** | `{record / annotate, findings}` | Capture reproducible exploratory snapshots separating verified Observed Data from User Interpretation. |

---

## 3. Design

### 3.1 Visualization Design
All visualizations are implemented directly in **D3.js** (`d3.scaleUtc`, `d3.scaleLinear`, `d3.scaleBand`, `d3.line`, `d3.stack`, `d3.axisBottom`, `d3.axisLeft`, `d3.format`) consuming only canonical data types:

1. **Monthly Multi-Series Line Chart (Primary Idiom for T3, T4, T5):**
   - *Marks & Channels:* Connected line paths encoding quantitative magnitude via aligned vertical position (`y`) over ordered time (`x`), series identity via colorblind-safe Okabe-Ito-derived hues, true zero via hollow diamond markers on `y = 0`, status flags (`e`/`u`) via white-filled rings (dashed for `u`), and missing/confidential periods via explicit path breaks (`d3.line().defined(p => p.value !== null)`) plus red/amber bottom-axis ticks.
   - *Rationale:* Position along a common scale is the highest-accuracy quantitative channel, and continuous line connections preserve seasonal slopes while breaks prevent misleading zero-imputation or false interpolation.
2. **Comparative Horizontal Bar Chart (T6):**
   - *Marks & Channels:* Horizontal bars encoding magnitude via aligned length from a common `0` baseline (supporting diverging crimson bars for negative `PCH_PRE`). Suppressed regions render explicit text annotations (`Suppressed (C)`) instead of misleading zero-height bars.
3. **Grouped & Stacked Bar Charts (T6 — Algorithmically Gated):**
   - *Grouped Bars:* Nested `d3.scaleBand` comparing `DOM` vs. `FOR` or multi-year values side-by-side.
   - *Stacked Bars:* `d3.stack()` enabled **strictly** when `unit.isAdditiveAcrossParts === true` (`NR` counts) and parts are mutually exclusive (`DOM` + `FOR`). Explicitly disabled with an explanatory message for `PC_TOT`, `P_THAB`, `P_KM2`, `PCH_PRE`, and `years` comparison mode.
4. **Deferred Choropleth Map:**
   - Intentionally disabled in Version 1 with a transparent explanation: rendering a single-vintage map over mixed NUTS 2021 (`NL31/33`, `PT16/17/18`) and NUTS 2024 codes without version-matched GISCO geometry would cause spatial distortion.

### 3.2 Interaction Design
The interface implements Shneiderman's *Overview first, zoom and filter, then details-on-demand* mantra and Munzner's *Manipulate + Facet* interaction principles:
- **Dynamic Filtering & Faceting:** Dependent searchable Country → NUTS Level → Region controls with Select All, Clear, and visible selection counts; active-filter indicator bar; Reset button; explicit NUTS statistical-unit disclaimer.
- **Coordinated Multiple Views:** Selecting a point on the D3 line chart, a bar, a legend chip, or a table row synchronizes the highlighted geographic entity across the active chart, the Details-on-Demand bar, and the paginated table.
- **Details-on-Demand:** Hover crosshairs and tooltips report exact formatted values, units, status flags, and confidential gaps; clicking locks a point into the Details-on-Demand inspector.
- **Study Notebook Workflow:** Captures active filter state and exact observed summary facts read-only alongside a separate User Interpretation field, exportable to Markdown.

### 3.3 Architectural and Technological Choices
- **Unified Full-Stack Next.js App Router + TypeScript (`strict: true`):** Eliminates separate backend infrastructure so the entire system runs locally and deploys as one Vercel application without external paid services.
- **Reusable 5-Layer Architecture:**
  1. *Ingestion* (`csvParser.ts` via PapaParse)
  2. *Validation* (`validatorAndCleaner.ts` + `nutsCatalog.ts`)
  3. *Data Mapping* (`mapping.ts` via Zod-validated `DatasetColumnMapping`)
  4. *Transformation* (`filterAndAggregate.ts`)
  5. *Visualization* (`src/components/charts/*.tsx`)
- **Handling the 213.5 MB CSV Within Vercel Limits:** Because Vercel Serverless Functions enforce a `4.5 MB` request body limit, `scripts/prepare-data.mjs` compresses the redundant repeated SDMX label strings into a **lossless `3.02 MB` gzipped code-only projection** plus metadata dictionaries (`data/processed/`), bundled via `outputFileTracingIncludes` in `next.config.ts`. Custom compatible CSV uploads are enforced at `<= 4.0 MB` on `/api/dataset/upload`.

### 3.4 Algorithm Engineering
1. **Multi-Vintage GISCO NUTS Matching & Boundary Overlap Detection (`validateDatasetGeography`):** Matches every distinct dataset geo code in $O(G)$ time against hash-indexed NUTS 2024 ($1,971$ entries) and NUTS 2021 ($2,010$ entries) maps, flags supranational aggregates and unmatched codes without dropping them, and cross-checks `(countryCode, year)` sets of NUTS 2021-only vs. NUTS 2024-only codes to detect double-counting overlaps (automatically catching Netherlands `2023`: `NL31/NL33` overlapping `NL35/NL36`).
2. **Composite-Key Duplicate Detection:** Hashes all active dimension columns (`keyColumns.join("|")`) in $O(N)$ time so rows differing on `unit`, `c_resid`, or `month` are never misclassified as duplicates.
3. **Honest Gap-Preserving Series Alignment:** Constructs the ordered union of selected `YYYY-MM` periods ($P$) and maps each series in $O(S \cdot P)$ time, inserting explicit `value: null` placeholders for missing periods so D3 line path generation (`defined`) cleanly breaks segments.
4. **Additivity-Aware Visualization Suitability Engine (`evaluateVisualizationSuitability`):** Evaluates temporal cardinality, category cardinality, and unit additivity flags (`isAdditiveAcrossParts`, `isAdditiveAcrossMonths`) to mark each idiom `recommended`, `available`, or `disabled` with human-readable academic rationales.

---

## 4. Realization

### 4.1 Implemented System & Verified Evidence
- **Bundled Authoritative Geography:** `data/geography/nuts-2024.json` (`1,971` entries) and `data/geography/nuts-2021.json` (`2,010` entries), fetched reproducibly from Eurostat GISCO via `npm run data:prepare`.
- **Bundled Lossless Dataset:** `data/processed/tour_occ_nin2m.compact.csv.gz` (`3.02 MB`) + `tour_occ_nin2m.meta.json`, verified to reproduce all **`587,590` rows**, **`10,866` nulls**, **`10,336` confidential `C`**, **`9,289` estimated `e`**, **`1,184` low-reliability `u`**, **`926` true zeros**, and **`0` duplicate keys** identically to the `213.5 MB` source CSV.
- **API Endpoints Verified:** `/api/dataset/overview` (`GET`), `/api/dataset/query` (`POST`), `/api/dataset/upload` (`POST`), `/api/dataset/export` (`POST`).
- **Automated Testing:** `14 / 14` Vitest unit and real-dataset integration tests pass (`tests/pipeline.test.ts` and `tests/bundledDataset.test.ts`), alongside strict TypeScript (`tsc --noEmit`), ESLint (`0` errors, `0` warnings), and production `next build`.

### 4.2 Limitations and Future Work
- Arbitrary third-party CSVs with non-Eurostat column names require a future interactive Column Mapping UI adapter (currently validated and rejected cleanly with missing-column diagnostics).
- Geographic choropleth mapping requires bundling version-matched GISCO NUTS 2024 and NUTS 2021 TopoJSON geometries and handling boundary-revision cartography explicitly.
- Local CSV uploads above `4.0 MB` on Vercel would require client-side streaming parsing in the browser to avoid serverless request-body caps.
