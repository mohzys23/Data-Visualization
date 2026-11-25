# EU Regional Data Explorer — Information Visualization System

> **University Course Project Notice**
> This project was created for an academic course at the **University of Perugia (*Università degli Studi di Perugia*)** via **UniStudium**:
>
> - **Course:** `Models and Algorithms for Data Visualization` (`26_436161`, Academic Year `2026/27`)
> - **Degree Programme:** *Corso di Laurea Magistrale in Data Science e Data Engineering* (`[M0619]` Ingegneria Informatica e Robotica) — cross-listed with `[M0622]` Engineering Management (*Data Visualization in Business Intelligence*)
> - **Instructors:** Prof. Giuseppe Liotta, Prof. Alessandra Tappini
> - **Author:** Moses Chukwuemeka Ubah
> - **Repository:** `https://github.com/mohzys23/Data-Visualization`

---

A full-stack, dynamic European regional data exploration and Information Visualization web application built with **Next.js App Router**, **TypeScript (`strict: true`)**, **Tailwind CSS**, **D3.js**, **PapaParse**, **Zod**, and **Vitest**.

Designed around the real Eurostat dataset **`tour_occ_nin2m_linear_2_0.csv`** (`ESTAT:TOUR_OCC_NIN2M(1.0)` — *Nights spent at tourist accommodation establishments by month and NUTS 2 region, from 2020 onwards*, **587,590 rows**, **35 European countries**, **827 distinct geographic codes**), the system lets users dynamically select countries, NUTS statistical levels (`0–3`), regions, time periods, guest residence breakdowns, and quantitative measures, while transparently inspecting data quality, NUTS vintage mismatches, and status flags.

---

## Key Features Implemented

- **Dynamic Multi-Country & Multi-Level NUTS Geography (Zero Hardcoding)**
  - Bundles official **Eurostat GISCO NUTS 2024** (`1,971` entries, primary) and **NUTS 2021** (`2,010` entries, legacy fallback) catalogs under `data/geography/`.
  - Resolves all `827` dataset `geo` codes: `821` NUTS 2024, `5` legacy NUTS 2021 (`NL31`, `NL33`, `PT16`, `PT17`, `PT18`), and `1` supranational aggregate (`EU27_2020`).
  - Explicitly discloses undeclared CSV NUTS vintage, flags the **Netherlands 2023 boundary overlap** (`NL31/33` + `NL35/36` both present in 2023), and explains in the UI that NUTS regions are statistical units rather than administrative states/provinces.
  - Dependent **Country → NUTS Level → Region** searchable selectors with *Select All*, *Clear*, and live selection counts.
- **Reusable 5-Layer Pipeline & 6 Explicit Data Representations**
  - Separates **Ingestion** (`csvParser.ts`) → **Validation** (`validatorAndCleaner.ts`) → **Data Mapping** (`mapping.ts`) → **Transformation** (`filterAndAggregate.ts`) → **Visualization** (`src/components/charts/`).
  - Never coerces missing/confidential observations (`10,866` rows) to zero; distinguishes them from `926` genuine observed zero (`0`) rows and preserves Eurostat flags (`e` estimated, `u` low reliability, `C` confidential).
- **User-Directed Analysis & Pure D3.js Visualizations**
  - **D3 Monthly Line Chart** (`d3.scaleUtc`, `d3.scaleLinear`, `d3.line().defined()`): breaks lines honestly across `null` gaps, draws hollow diamonds for true `0`, ringed markers for `e`/`u` flags, red/amber bottom ticks for suppressed months, interactive hover crosshair tooltips, and clickable legend coordination.
  - **D3 Comparative Bar Chart**: aligned horizontal bars supporting diverging `0%` baselines for `PCH_PRE` and explicit labels for suppressed regions.
  - **D3 Grouped & Stacked Bar Charts**: compares Domestic (`DOM`) vs. Foreign (`FOR`) or Years side-by-side; **algorithmically gates Stacked Bars** so stacking is enabled *only* for strictly additive `NR` counts and blocked with an explanation for non-additive units (`PC_TOT`, `P_THAB`, `P_KM2`, `PCH_PRE`).
  - **Coordinated Views & Details-on-Demand**: selecting a region or point synchronizes the chart, details inspector, and paginated/sortable **Filtered Records Table** with RFC 4180 **CSV Export**.
- **Academic InfoVis Support**
  - Built-in **InfoVis Concept Guide** panel and interactive **Study & Analysis Record** that separates auto-captured **Observed Data** from the user's own **Interpretation** and exports to Markdown.

---

## Project Structure

```text
.
├── data/
│   ├── geography/
│   │   ├── nuts-2024.json                 # Official Eurostat GISCO NUTS 2024 catalog (1,971 entries)
│   │   └── nuts-2021.json                 # Official Eurostat GISCO NUTS 2021 catalog (2,010 entries)
│   └── processed/
│       ├── tour_occ_nin2m.compact.csv.gz  # Lossless code-only projection (3.02 MB, 587,590 rows)
│       └── tour_occ_nin2m.meta.json       # Source headers, empty-column stats & label dictionaries
├── docs/
│   ├── PROJECT_GUIDE.md                   # Course project guide & principles
│   ├── DATA_AUDIT.md                      # Verified CSV audit, data model & {action, target} tasks
│   ├── LEARNING_RECORD.md                 # Feature-by-feature InfoVis design & theory record
│   └── REPORT_DRAFT.md                    # Course report draft (Introduction → Realization)
├── scripts/
│   └── prepare-data.mjs                   # Reproducible GISCO fetch + lossless CSV compression script
├── src/
│   ├── app/
│   │   ├── api/dataset/
│   │   │   ├── overview/route.ts          # GET dataset quality report, dimensions & NUTS metadata
│   │   │   ├── query/route.ts             # POST validated filter query -> coordinated chart + table payload
│   │   │   ├── upload/route.ts            # POST compatible CSV upload (<= 4.0 MB)
│   │   │   └── export/route.ts            # POST filtered canonical CSV download
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/
│   │   ├── charts/
│   │   │   ├── chartUtils.ts              # Palette, formatters, UTC parser, ResizeObserver hook
│   │   │   ├── D3MonthlyLineChart.tsx     # Pure D3 multi-series temporal line chart
│   │   │   ├── D3ComparativeBarChart.tsx  # Pure D3 horizontal comparative / diverging bar chart
│   │   │   └── D3BreakdownBarChart.tsx    # Pure D3 grouped & additivity-gated stacked bar chart
│   │   └── explorer/
│   │       ├── DataQualityPanel.tsx       # Pre/post-cleaning quality report, NUTS audit & CSV upload
│   │       ├── InfoVisGuidePanel.tsx      # In-app InfoVis theory & implementation mapping guide
│   │       ├── RecordsTable.tsx           # Coordinated paginated/sortable table & CSV export
│   │       ├── SearchableMultiSelect.tsx  # Accessible multi-select with Select All / Clear / counts
│   │       ├── StudyNotebook.tsx          # Observed Data vs. User Interpretation notebook (MD export)
│   │       └── TourismExplorerApp.tsx     # Main coordinated explorer workspace
│   └── lib/
│       ├── data/serverDatasetStore.ts     # Server singleton cache + bounded ephemeral upload store
│       ├── geography/nutsCatalog.ts       # GISCO NUTS 2024 + 2021 loader, matcher & overlap detector
│       ├── pipeline/
│       │   ├── csvParser.ts               # Layer 1: PapaParse ingestion, strict numeric/time & CSV export
│       │   ├── mapping.ts                 # Layer 3: Reusable DatasetColumnMapping & unit additivity catalog
│       │   ├── validatorAndCleaner.ts     # Layers 2–3: Validation, duplicate detection & canonical cleaning
│       │   └── filterAndAggregate.ts      # Layer 4: Filtering, explicit aggregation & idiom suitability engine
│       └── types/data.ts                  # Strict TypeScript interfaces for all 6 data representations
└── tests/
    ├── pipeline.test.ts                   # Unit tests: parsing, validation, flags, NUTS, aggregation, export
    └── bundledDataset.test.ts             # Integration test against all 587,590 real Eurostat rows
```

---

## Installation & Local Development

### Prerequisites
- **Node.js 20+** (tested with Node `v22.23.4` and npm `10.9.9`)

### Setup & Run
```bash
# 1. Install dependencies
npm install

# 2. (Optional) Regenerate GISCO NUTS catalogs & lossless compact dataset from raw CSV
# Requires tour_occ_nin2m_linear_2_0.csv in the project root and internet access for GISCO:
npm run data:prepare

# 3. Start the local development server
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

### Environment Variables
None required for the core application. No external database, authentication provider, or paid API is used.

---

## Running Tests & Quality Checks

```bash
npm run typecheck   # TypeScript strict check (tsc --noEmit)
npm run lint        # ESLint (next/core-web-vitals + typescript)
npm test            # Vitest unit + 587,590-row real-dataset integration tests
npm run build       # Production Next.js build verification
```

---

## Deployment on Vercel & Engineering Constraints

Deploy directly as a single Next.js application on Vercel (connect the repository or run `vercel`).

### Checked Vercel Deployment Constraints
1. **Request Body Size Limit (`4.5 MB` hard cap on Vercel Serverless Functions)**
   - The raw `tour_occ_nin2m_linear_2_0.csv` is **213.5 MB** (`203.62 MiB`), so it cannot be uploaded through a single Vercel API Route POST.
   - **Solution implemented**: `scripts/prepare-data.mjs` strips only constant metadata and redundant repeated label columns into a **lossless 3.02 MB gzipped CSV + 28 KB metadata dictionary** (`data/processed/`), traced into API routes via `outputFileTracingIncludes` in `next.config.ts`. All `587,590` rows, `827` geos, `5` units, and all status/confidentiality flags remain 100% intact.
   - Custom user CSV uploads via `/api/dataset/upload` are explicitly validated and capped at **`4.0 MB`** (returning HTTP `413` with a clear explanation if exceeded).
2. **Serverless Bundle Size & Cold-Start Time**
   - Total bundled data (`nuts-2024.json` 633 KB + `nuts-2021.json` 644 KB + `tour_occ_nin2m.compact.csv.gz` 3.02 MB) is **~4.3 MB**, well within Vercel's 250 MB unzipped function limit.
   - Cold-start decompression + canonical pipeline initialization completes in ~2 seconds and is cached in process memory across warm requests.
3. **Ephemeral Memory / Storage**
   - Custom uploaded CSVs are held in bounded in-process memory (max 5 recent sessions) without writing to persistent storage; if a serverless instance recycles, the UI notifies the user and falls back cleanly to the bundled Eurostat dataset.
   - CSV exports via `/api/dataset/export` are capped at `50,000` rows per download to stay well below response payload and execution limits.

---

## Implemented Features vs. Remaining / Future Work

### Implemented in Version 1
- Full 587,590-row Eurostat `tour_occ_nin2m` ingestion, validation, cleaning, filtering, and export.
- Bundled official GISCO NUTS 2024 + NUTS 2021 catalogs with mixed-vintage & NL 2023 overlap detection.
- Dependent searchable Country → NUTS Level (0–3) → Region selectors + Year/Month/Residence/Unit/Flag controls.
- Three pure D3.js charts (Monthly Line, Comparative Bar, Grouped/Stacked Bar) with algorithmic suitability gating, honest null gaps, true-zero markers, and coordinated Details-on-Demand.
- Pre/post-cleaning Data Quality panel, InfoVis Concept Guide, Study & Analysis Notebook (Markdown export), unit & integration tests, and university report draft.

### Documented Future Extensions
- **Version-Matched Choropleth Map**: deferred until official GISCO GeoJSON boundary geometries for both NUTS 2024 and NUTS 2021 are bundled and justified by a spatial comparison task (prevents mismatched polygon joins).
- **Arbitrary Third-Party CSV Column-Mapping UI**: the internal `DatasetColumnMapping` adapter already decouples source columns from visualizations; a future interactive mapping wizard would let users map non-Eurostat CSV headers and declare custom unit additivity.
- **Large Client-Side CSV Streaming**: parsing local files > 4 MB directly in a browser Web Worker to bypass Vercel's 4.5 MB server upload cap.
