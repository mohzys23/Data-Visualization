# Dataset Audit, Proposed Data Model & Task Abstraction

Source inspected: `tour_occ_nin2m_linear_2_0.csv`
Audit date: 2026-11-25

---

## 1. File Format & Dimensions

| Property | Observed Value |
|---|---|
| Filename | `tour_occ_nin2m_linear_2_0.csv` |
| Format | Eurostat SDMX-CSV 2.0 (paired code + label columns) |
| Size on disk | `213,507,079` bytes (~203.6 MiB / 213.5 MB) |
| Encoding & line endings | UTF-8 (no BOM), CRLF (`\r\n`) |
| Total lines / data rows | `587,591` lines (`1` header + `587,590` observation rows) |
| Columns | `23` |
| Eurostat Dataflow ID | `ESTAT:TOUR_OCC_NIN2M(1.0)` |
| Dataset title | *Nights spent at tourist accommodation establishments by month and NUTS 2 region (from 2020 onwards)* |
| Compact lossless size | Stripping redundant constant/label columns into a code-only projection compresses to **3.02 MB (gzip)** with zero row or flag loss |

---

## 2. Column Inventory & Inferred Types

| # | Column Name | Distinct | Non-Empty | Empty | Inferred Type / InfoVis Role | Notes |
|---:|---|---:|---:|---:|---|---|
| 1 | `STRUCTURE` | 1 | 587,590 | 0 | Constant metadata (`dataflow`) | Identical on every row |
| 2 | `STRUCTURE_ID` | 1 | 587,590 | 0 | Constant metadata (`ESTAT:TOUR_OCC_NIN2M(1.0)`) | Identifies source dataflow |
| 3 | `STRUCTURE_NAME` | 1 | 587,590 | 0 | Constant metadata (98-char string) | ~57.6 MB of raw file size |
| 4 | `freq` | 1 | 587,590 | 0 | Categorical constant (`A`) | Annual reporting cycle (months are stored in `month`) |
| 5 | `Time frequency` | 1 | 587,590 | 0 | Label for `freq` (`Annual`) | Redundant label |
| 6 | `c_resid` | 3 | 587,590 | 0 | **Categorical dimension** (`TOTAL`, `DOM`, `FOR`) | Residence of guest; `TOTAL` overlaps `DOM` + `FOR` |
| 7 | `Country of residence` | 3 | 587,590 | 0 | Label for `c_resid` | `Total`, `Domestic country`, `Foreign country` |
| 8 | `nace_r2` | 1 | 587,590 | 0 | Constant dimension (`I551-I553`) | Scope: hotels, short-stay, camping/RV/trailer parks |
| 9 | `Statistical classification... (NACE Rev. 2)` | 1 | 587,590 | 0 | Label for `nace_r2` (109-char string) | ~64.0 MB of raw file size |
| 10 | `month` | 13 | 587,590 | 0 | **Ordered / cyclic temporal dimension** (`M01`–`M12`, `TOTAL`) | `TOTAL` is annual sum/aggregate; must NOT be mixed with `M01`–`M12` |
| 11 | `Month` | 13 | 587,590 | 0 | Label for `month` (`January`–`December`, `Total`) | Display label |
| 12 | `unit` | 5 | 587,590 | 0 | **Categorical measure-unit selector** | 5 mutually incompatible units; **cannot be aggregated together** |
| 13 | `Unit of measure` | 5 | 587,590 | 0 | Label for `unit` | Display label |
| 14 | `geo` | 827 | 587,590 | 0 | **Hierarchical geographic key** (NUTS 0–3 + `EU27_2020`) | Stable code used to join GISCO NUTS metadata |
| 15 | `Geopolitical entity (reporting)` | 827 | 587,590 | 0 | Source label for `geo` | Contains `(NUTS 2021)` suffixes on 5 legacy codes |
| 16 | `TIME_PERIOD` | 6 | 587,590 | 0 | **Ordered temporal key (Year)** (`2020`–`2025`) | Integer year; combined with `month` forms `YYYY-MM` |
| 17 | `Time` | 0 | 0 | 587,590 | Empty SDMX placeholder | 100% empty |
| 18 | `OBS_VALUE` | — | 576,724 | 10,866 | **Quantitative measure** (ratio or interval depending on `unit`) | Float/integer; empty = confidential or low reliability (never zero) |
| 19 | `Observation value` | 0 | 0 | 587,590 | Empty SDMX placeholder | 100% empty |
| 20 | `OBS_FLAG` | 3 | 10,473 | 577,117 | **Categorical quality metadata** (`""`, `e`, `u`) | `e` = estimated (9,289), `u` = low reliability (1,184) |
| 21 | `Observation status (Flag) V2 structure` | 3 | 10,473 | 577,117 | Label for `OBS_FLAG` | `estimated`, `low reliability` |
| 22 | `CONF_STATUS` | 2 | 10,336 | 577,254 | **Categorical confidentiality metadata** (`""`, `C`) | `C` = confidential (10,336 rows, all with empty `OBS_VALUE`) |
| 23 | `Confidentiality status (flag)` | 2 | 10,336 | 577,254 | Label for `CONF_STATUS` | `confidential` |

---

## 3. Geographic Coverage & NUTS Catalog Matching

The CSV does **not** explicitly declare a single NUTS vintage in a header field. Matching all **827 distinct `geo` codes** against the official Eurostat GISCO attribute tables (`NUTS_AT_2024.csv` with 1,971 entries and `NUTS_AT_2021.csv` with 2,010 entries) yields:

| Category | Count | Details |
|---|---:|---|
| Matched in **NUTS 2024** | **821** | Includes **41** NUTS 2024–only codes in FI, LV, NL (`NL35`, `NL36`), NO, and PT (`PT19`, `PT1A`–`PT1D`, plus NUTS 3 children) |
| Matched in **NUTS 2021 only** (legacy codes in same CSV) | **5** | `NL31` Utrecht (2020–2023), `NL33` Zuid-Holland (2020–2023), `PT16` Centro (PT) (2020–2022), `PT17` Área Metropolitana de Lisboa (2020–2022), `PT18` Alentejo (2020–2022) |
| Matched in **neither** NUTS 2024 nor NUTS 2021 | **1** | `EU27_2020` (*European Union - 27 countries (from 2020)*) — supranational Eurostat aggregate; only **87 rows** (annual `month=TOTAL` only, no monthly series) |

### Hierarchy Breakdown in the Dataset
- **35 countries (NUTS 0, 2-char codes)**: `AL`, `AT`, `BE`, `BG`, `CH`, `CY`, `CZ`, `DE`, `DK`, `EE`, `EL`, `ES`, `FI`, `FR`, `HR`, `HU`, `IE`, `IS`, `IT`, `LI`, `LT`, `LU`, `LV`, `ME`, `MK`, `MT`, `NL`, `NO`, `PL`, `PT`, `RO`, `RS`, `SE`, `SI`, `SK`. (Covers EU-27 + EFTA `CH, IS, LI, NO` + Candidate/Enlargement `AL, ME, MK, RS`; does **not** include UK, TR, BA, XK, etc.)
- **101 NUTS 1 regions** (3-char codes) — present for all 35 countries.
- **274 NUTS 2 regions** (4-char codes) — present for all 35 countries (includes the 5 legacy NUTS 2021 codes for NL and PT).
- **416 NUTS 3 regions** (5-char codes) — present **only in 2024–2025** and **only for 19 of 35 countries** (`BE, CZ, EE, EL, FI, HR, HU, IT, LI, LT, LU, LV, MK, NO, PT, RS, SE, SI, SK`). Notably absent at NUTS 3: `DE, FR, ES, NL, AT, PL, RO, BG, DK, IE, CH, AL, CY, IS, ME, MT`.
- **1 supranational aggregate**: `EU27_2020` (annual `TOTAL` only).

---

## 4. Temporal Coverage & Gaps

- **Years**: `2020` through `2025` (6 years).
- **Months**: `M01`–`M12` plus `TOTAL` (annual summary row).
- **Country-level year gaps**:
  - `CH` (Switzerland), `CY` (Cyprus): `2021–2025` (missing `2020`).
  - `ME` (Montenegro): `2022–2025` (missing `2020–2021`).
  - `IS` (Iceland): `2020–2023, 2025` (**missing `2024`**).
  - `MK` (North Macedonia): `2020–2024` (missing `2025`).
- **NUTS 3 structural break**: `0` rows in `2020–2023`, `60,684` rows in `2024`, `77,259` rows in `2025`.
- **NUTS 2021 → NUTS 2024 boundary break & 2023 overlap**:
  - **Portugal**: clean switch between `PT16/17/18` (`2020–2022`) and `PT19/1A/1B/1C/1D` (`2023–2025`).
  - **Netherlands**: **overlaps in `2023`** — both legacy NUTS 2021 (`NL31`, `NL33`: `2020–2023`) and NUTS 2024 (`NL35`, `NL36`: `2023–2025`) appear in `2023`. Blindly summing all `NL` NUTS 2 rows in `2023` would double-count Utrecht and Zuid-Holland. This proves **both** official GISCO NUTS 2024 (primary) and NUTS 2021 (legacy fallback) catalogs are genuinely required for this dataset.

---

## 5. Measures, Units & Quantitative Profile

| `unit` Code | Label | Non-Missing | Missing | True Zero | Negative | Min | Max | Interpretation & Scale Type |
|---|---|---:|---:|---:|---:|---:|---:|---|
| `NR` | Number | 122,471 | 2,386 | 283 | 0 | `0` | `3,144,708,979` | Raw count of tourist nights (Ratio, integer, additive across non-overlapping geos/months) |
| `PC_TOT` | Percentage of total | 122,288 | 2,386 | 100 | 0 | `0.0` | `100.0` | Share of total (%) (Ratio, non-additive) |
| `P_THAB` | Per thousand inhabitants | 122,081 | 2,386 | 205 | 0 | `0.0` | `169,645.85` | Tourism intensity per 1,000 residents (Ratio, non-additive) |
| `P_KM2` | Per square kilometre | 119,203 | 2,378 | 307 | 0 | `0.0` | `90,883.26` | Spatial tourism density (Ratio, non-additive) |
| `PCH_PRE` | Percentage change on previous period | 90,681 | 1,330 | 31 | 24,151 | `-100.0` | `100,869.12` | Period-over-period % change (Interval/diverging around 0; non-additive) |

---

## 6. Data Quality Findings (Missing, Duplicates, Flags, Outliers)

1. **Duplicate composite keys**: **`0` duplicates** on `(freq, c_resid, nace_r2, month, unit, geo, TIME_PERIOD)`. Every row is uniquely identified by that 7-tuple.
2. **Non-numeric values in `OBS_VALUE`**: **`0`** (all 576,724 non-empty values parse cleanly as finite numbers).
3. **Missing observations (`10,866` rows, 1.85%)** — **every single missing value has an explicit Eurostat status/confidentiality flag**:
   - `CONF_STATUS = 'C'` (confidential): `10,336` rows (all empty `OBS_VALUE`).
   - `OBS_FLAG = 'u'` (low reliability): `530` rows with empty `OBS_VALUE`, plus `654` rows with a numeric value present (`1,184` total).
4. **Estimated observations**: `OBS_FLAG = 'e'` (`9,289` rows, all with numeric values present).
5. **True zeros (`926` rows, including `283` in `NR`)**: Genuine observed zeros (e.g., strict 2020 COVID-19 lockdown closures), which must be visually distinguished from the `10,866` missing/suppressed observations.
6. **Extreme `PCH_PRE` outliers (`121` rows > `+5,000%`, max `+100,869.12%` in `BE35`, Apr 2021, `DOM`)**: Legitimate COVID-19 low-base rebound effects when comparing spring 2021 against spring 2020 lockdowns, not parsing errors.
7. **Published total vs. component rounding**: In `NR`, `76` of `9,389` complete 12-month series differ by `1–2` nights between `month=TOTAL` and `sum(M01..M12)`, and `132` of `40,426` complete residence triples differ by `1` night between `c_resid=TOTAL` and `DOM + FOR`. Eurostat's published totals must be preserved as-is and never mixed with component rows.

---

## 7. Data & Deployment Limitations Affecting Scope

1. **Mixed NUTS vintages (2024 primary + 2021 legacy)**: Neither NUTS 2024 nor NUTS 2021 alone matches 100% of codes. The geography module should bundle both official GISCO catalogs (`NUTS 2024` primary + `NUTS 2021` fallback) and explicitly report vintage matches, legacy codes, and non-NUTS aggregates (`EU27_2020`).
2. **Incompatible dimensions cannot be auto-summed**: Mixing `unit` values, summing `TOTAL` with `DOM`/`FOR`, or summing `month=TOTAL` with `M01`–`M12` would produce invalid numbers. Filters must require a single `unit` for quantitative charting and default to `c_resid = TOTAL` and `month ∈ M01..M12` (for monthly series).
3. **213.5 MB raw CSV vs. Vercel deployment limits**:
   - Vercel Serverless Function HTTP request body limit is **4.5 MB** (cannot POST the raw 213.5 MB CSV over an API route).
   - Vercel Serverless Function unzipped bundle limit is **250 MB** and Hobby execution timeout is **10–60s**.
   - **Recommended engineering strategy**:
     - Bundle a lossless pre-indexed/gzipped representation of the supplied dataset (**~3.02 MB gzipped**) inside the app so Vercel deployments load all 587,590 rows reliably and fast with zero external DB.
     - Locally, also support reading `tour_occ_nin2m_linear_2_0.csv` directly.
     - For custom user CSV uploads, clearly enforce and document the upload limit (up to 4 MB via server Route Handler, or client-side streaming parse for larger local CSVs without hitting Vercel's 4.5 MB payload cap).

---

## 8. Proposed Data Model (Munzner / Academic Abstraction)

### Dataset Type
- **Multidimensional Temporal Table + Tree (Geographic Hierarchy)**
  - **Table**: 587,590 items (observations) keyed by `(geo, TIME_PERIOD, month, c_resid, unit)` with constant scope `(freq='A', nace_r2='I551-I553')`.
  - **Tree**: 4-level NUTS geographic hierarchy (`NUTS 0 → NUTS 1 → NUTS 2 → NUTS 3`), plus 1 root-level supranational aggregate (`EU27_2020`).

### Reusable 5-Layer Architecture × 6 Data Representations
To ensure future compatible datasets can be plugged in without rewriting D3 charts or UI filters, the pipeline separates concerns into 5 independent layers producing 6 explicit representations:

| Layer | Responsibility | Output Representation |
|---|---|---|
| **1. Data Ingestion** | Load raw CSV or lossless compact index (Eurostat tourism v1; compatible SDMX-CSV files via file loader; arbitrary CSVs documented as future extension) | **Original Source** (untouched raw records) → **Parsed Records** (trimmed headers, raw strings preserved) |
| **2. Validation** | Verify required columns, finite numeric parsing, composite-key uniqueness, status/confidentiality flag classification, and GISCO NUTS 2024 + 2021 catalog matching | **Validated Records** + **Pre-Cleaning Data Quality Report** |
| **3. Data Mapping** | Map source columns via a typed `DatasetColumnMapping` adapter (`geoField`, `yearField`, `monthField`, `categoryFields[]`, `unitField`, `measureField`, `flagFields[]`) to dataset-agnostic semantic roles | **Cleaned Canonical Records** (role-based schema independent of Eurostat column names) |
| **4. Transformation** | Filter by country, NUTS level, regions, years, months, unit, residence, and flag options; compute explicit summaries & series (no silent zero-fill, no invalid cross-unit or mixed-vintage sums) | **Filtered View** → **Aggregated / Direct Chart Series** |
| **5. Visualization** | D3 multi-series monthly line chart + interactive explorer consuming ONLY the canonical `ChartSeries` and `DimensionCatalog` interfaces | Interactive SVG chart, tooltips, legend, table, CSV export |

---

## 9. Proposed User Tasks (`{action, target}` Pairs — Munzner Framework)

| ID | User Goal | Munzner `{action, target}` | Supported By |
|---|---|---|---|
| **T1** | Inspect overall dataset scope, schema, and data quality (missing/confidential/estimated rows, NUTS vintage mismatches) | `{summarize, attributes}` & `{identify, anomalies}` | Dataset Overview & Pre-Cleaning Data Quality Report |
| **T2** | Select European countries, choose an available NUTS level (0–3), and pick specific regions to examine | `{browse / lookup, geographic hierarchy}` | Dependent Country → NUTS Level → Region searchable selectors |
| **T3** | Track monthly seasonal patterns and multi-year trends (2020–2025) of tourism nights for selected regions | `{discover / explore, trends}` | D3 Multi-Series Monthly Line Chart (ordered time × quantitative measure) |
| **T4** | Compare tourism activity across multiple regions (within one country or across European countries) under the same metric and guest-residence filter | `{compare, trajectories / values}` | Multi-line D3 chart with distinct categorical color channel, interactive hover tooltip, and synchronized summary cards |
| **T5** | Distinguish genuine zero tourism nights from confidential (`C`) or low-reliability (`u`) missing observations, and spot estimated (`e`) values | `{identify, outliers / missingness}` | Broken line segments for `null` gaps, distinct markers for true `0` vs. flagged (`e`/`u`) vs. suppressed (`C`) months, plus Data Quality panel |
| **T6** | Inspect exact underlying records and export the cleaned/filtered slice for external analysis | `{lookup, individual values}` & `{derive / export, subset}` | Paginated Filtered Records Table, Details-on-Demand Panel & CSV Export |
| **T7** | Compare selected regions, years, or guest-residence breakdowns (`DOM` vs. `FOR`) using an appropriate idiom gated by measure additivity | `{compare, categories / distributions}` | Visualization Suitability Engine + D3 Comparative Bar & Grouped/Stacked Bar Charts |
| **T8** | Capture a reproducible research note separating observed filtered facts from user interpretation | `{record / annotate, findings}` | Interactive Study & Analysis Record (auto-filled Observed Data vs. User Interpretation, Markdown export) |

---

## 10. Visualization Suitability Rules (Preventing Misleading Charts)

To support user-directed analysis without permitting misleading encodings, the chart selector recommends and gates idioms directly from the canonical query state and measure semantics:

| Idiom | Enabled / Recommended When | Explicitly Gated / Blocked When |
|---|---|---|
| **D3 Monthly Line Chart** | Ordered monthly time dimension (`M01`–`M12`) spans ≥ 2 periods; compares 1+ regions or residence categories over time | Only annual `TOTAL` or a single month is selected (recommends Bar Chart instead) |
| **D3 Comparative Bar Chart** | Comparing multiple regions or periods on a single metric (`NR`, `P_THAB`, `P_KM2`, `PC_TOT`, `PCH_PRE`, with diverging baseline at `0` for `PCH_PRE`) | Zero regions selected or all selected cells are missing/suppressed |
| **D3 Grouped Bar Chart** | Breakdown dimension selected (e.g., `c_resid`: `DOM` vs. `FOR`, or multi-year comparison per region) across any compatible single unit | Only one breakdown category is active |
| **D3 Stacked Bar Chart** | Breakdown parts are mutually exclusive **and** measure is strictly additive (`unit === 'NR'` and breakdown excludes overlapping `TOTAL`) | **Blocked** for non-additive units (`PC_TOT`, `P_THAB`, `P_KM2`, `PCH_PRE`) or when `TOTAL` is mixed with `DOM`/`FOR` — UI explains *why* |
| **Geographic Map** | Only when a single NUTS level + matching GISCO boundary GeoJSON vintage are loaded and task compares spatial distribution | **Deferred in V1** (no boundary geometry bundled yet; documented cleanly rather than rendering mismatched NUTS 2021/2024 shapes) |
| **Coordinated Data Table** | Always available — synchronized with chart selection/click (details-on-demand + pagination + CSV export) | Never disabled; displays clear empty state if 0 rows match |

---

## 11. Open Questions / Items for Review Before Building Stage 1

Please confirm you approve proceeding to **Stage 1 (Scaffolding)** with:
1. **Audit & NUTS Catalogs**: Bundling official Eurostat GISCO **NUTS 2024 (primary)** + **NUTS 2021 (legacy fallback)**, justified by the 5 legacy NL/PT codes and 2023 NL overlap found in `tour_occ_nin2m_linear_2_0.csv`.
2. **Reusable 5-Layer Pipeline & Vercel Strategy**: Lossless compact gzipped index (~3.02 MB) of the supplied dataset for fast local + Vercel deployment, raw local CSV support, documented 4.5 MB server upload limit, and strict separation of Ingestion → Validation → Data Mapping → Transformation → Visualization (arbitrary third-party CSVs documented as future extension).
3. **User-Directed Analysis Scope**: Starting with coordinated views — D3 Monthly Line Chart, D3 Comparative / Grouped / Stacked Bar Charts (with algorithmic additivity gating), Coordinated Table + Details-on-Demand, Data Quality Report, and the Study & Analysis Record (Observed Data vs. User Interpretation). Map deferred unless we explicitly decide to add GISCO GeoJSON boundaries later.
