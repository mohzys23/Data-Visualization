# EU Regional Data Explorer — Information Visualization System

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Vercel-000000?style=flat&logo=vercel&logoColor=white)](https://visualization-tool-two.vercel.app/)
[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fmohzys23%2FData-Visualization)
[![GitHub stars](https://img.shields.io/github/stars/mohzys23/Data-Visualization?style=social)](https://github.com/mohzys23/Data-Visualization)
[![GitHub forks](https://img.shields.io/github/forks/mohzys23/Data-Visualization?style=social)](https://github.com/mohzys23/Data-Visualization/fork)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

**Live App:** [visualization-tool-two.vercel.app](https://visualization-tool-two.vercel.app/) · **Fork:** [Fork this repository](https://github.com/mohzys23/Data-Visualization/fork) · **Star:** Support the project on GitHub!

> **University Course Project Notice**
> This project was created for an academic course at the **University of Perugia (*Università degli Studi di Perugia*)**:
>
> - **Course:** `Models and Algorithms for Data Visualization` (`26_436161`, Academic Year `2026/27`)
> - **Degree Programme:** *Corso di Laurea Magistrale in Data Science e Data Engineering* (`[M0619]` Ingegneria Informatica e Robotica) — cross-listed with `[M0622]` Engineering Management (*Data Visualization in Business Intelligence*)
> - **Instructors:** Prof. Giuseppe Liotta, Prof. Alessandra Tappini
> - **Author:** Moses Chukwuemeka Ubah
> - **Repository:** `https://github.com/mohzys23/Data-Visualization`

---

An interactive European regional data exploration and **D3.js** Information Visualization web application built with **Next.js 15 (App Router)**, **React 19**, **TypeScript (`strict: true`)**, **Tailwind CSS v4**, **D3.js**, **PapaParse**, **read-excel-file**, **Zod**, and **Vitest**.

Upload your own **`.csv`**, **`.tsv`** (including bulk Eurostat wide matrices), or **`.xlsx`** datasets directly in the browser, or explore the bundled Eurostat regional dataset **`tour_occ_nin2m_linear_2_0.csv`** (**587,590 rows**, **35 European countries**, **827 geographic codes**) with zero hardcoded region filters.

---

## How Data & Storage Work (No Database or Login Required)

| What | Where it runs / is stored | Details |
| :--- | :--- | :--- |
| **Uploaded Files (`.csv`, `.tsv`, `.xlsx`)** | **Browser memory only** (React state) | Parsed locally via 1 MB `PapaParse` chunks / `read-excel-file`. Files never leave your device or touch Vercel servers, and clear on page refresh or clicking **Clear / Upload New Data**. |
| **GISCO NUTS Lookup Catalogs** | **Bundled JSON fetched on demand** | Official NUTS 2024 & NUTS 2021 JSON catalogs (`data/geography/`) fetched once from `/api/geography/catalogs` and cached in the browser tab to resolve codes locally. |
| **Bundled Eurostat Dataset (`tour_occ_nin2m`)** | **Server process memory** (`data/processed/`) | Lossless `3.0 MB` gzipped CSV + `28 KB` dictionary queried via `/api/dataset/overview`, `/api/dataset/query`, and `/api/dataset/export`. |
| **Saved Analysis Notes** | **`window.localStorage`** (`eu-regional-notes-v1`) | Notes logged in the **Notes & Report** tab are persisted locally in your browser without user accounts or an external database. |

---

## Key Features

- **100% Client-Side Multi-Format Upload & Mapping**
  - Supports **CSV**, **TSV** (auto-unpivoting Eurostat bulk wide TSVs formatted as `dim1,dim2,...,geo\TIME_PERIOD`), and **Excel (`.xlsx`)** with multi-sheet selection.
  - Includes a **10-row sample preview** (showing mapped columns first with live role badges) and a searchable custom dropdown mapper (`Geography`, `Time / Year`, `Numeric Value`, `Unit`, `Category`, `Month`, `Place Label`).
  - Zero forced selections: datasets open with empty country/region picks and automatically default multi-dimension files to populated numeric slices instead of empty alphabetical slices.
- **Official GISCO NUTS 2024 + 2021 Validation**
  - Resolves geographic codes against bundled **NUTS 2024** (`1,971` entries) and legacy **NUTS 2021** (`2,010` entries), transparently flagging vintage fallbacks (e.g., `NL31`, `NL33`, `PT16–PT18`) and the Netherlands 2023 overlap (`NL31/33` + `NL35/36`), while keeping non-NUTS custom codes intact.
  - Preserves Eurostat quality markers (`e` estimated, `u` low reliability, `C` confidential) and strictly separates missing/suppressed `null` values from genuine `0` observations.
- **Interactive D3.js Charts & Algorithmic Suitability Checks**
  - **Monthly Line Chart:** `d3.scaleUtc` + `d3.scaleLinear` with clean X-axis tick spacing, honest gap breaks across `null` periods, hollow diamonds for true zeros, ringed markers for flagged points, hover crosshairs, and unified clickable series chips.
  - **Comparative Bar Chart:** Horizontal bars supporting positive/negative diverging baselines (`PCH_PRE`) and explicit missingness indicators.
  - **Grouped & Stacked Bar Charts:** Automatically blocks stacking on non-additive metrics (`PCH_PRE`, `PC_TOT`, `P_THAB`, `P_KM2`) and allows stacking only on strictly additive counts (`NR`).
  - **Coordinated Records Table:** Paginated, searchable, sortable table synchronized with chart selections plus filtered **CSV** export.
- **Chart Exports, Editable Report Builder & Analysis Notes**
  - Export active D3 figures directly as **PNG** or **SVG**.
  - Build and edit reports synced live from your active dataset and filters (`Report Title`, `Author`, `Overview`, `Data Quality`, `Methodology`, `Findings`) and export as **Plain Text (`.txt`)**, **Word (`.doc`)**, **HTML + Embedded Chart (`.html`)**, **Copy Text**, or **Print / Save PDF**.

---

## Project Structure

```text
.
├── data/
│   ├── geography/
│   │   ├── nuts-2024.json                 # Bundled GISCO NUTS 2024 catalog (633 KB)
│   │   └── nuts-2021.json                 # Bundled GISCO NUTS 2021 catalog (644 KB)
│   └── processed/
│       ├── tour_occ_nin2m.compact.csv.gz  # Lossless code-only Eurostat bundle (3.0 MB, 587,590 rows)
│       └── tour_occ_nin2m.meta.json       # Headers & label dictionaries (28 KB)
├── scripts/
│   └── prepare-data.mjs                   # Rebuilds GISCO catalogs & compact bundle from raw CSV
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── dataset/
│   │   │   │   ├── overview/route.ts      # GET bundled dataset audit & dimensions
│   │   │   │   ├── query/route.ts         # POST filter query -> chart & table payload
│   │   │   │   ├── export/route.ts        # POST filtered CSV download
│   │   │   │   └── upload/route.ts        # Legacy small-CSV API endpoint (superseded in UI by browser streaming)
│   │   │   └── geography/catalogs/route.ts# GET GISCO NUTS catalogs for browser-local matching
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/
│   │   ├── charts/
│   │   │   ├── chartUtils.ts
│   │   │   ├── D3MonthlyLineChart.tsx
│   │   │   ├── D3ComparativeBarChart.tsx
│   │   │   └── D3BreakdownBarChart.tsx
│   │   ├── explorer/
│   │   │   ├── RegionalDataExplorer.tsx   # Start workspace, filters, tabs, exports & report UI
│   │   │   ├── CsvUploadDropzone.tsx      # Dropzone, 10-row sample preview & column mapper
│   │   │   ├── SearchableMultiSelect.tsx
│   │   │   ├── DataQualityPanel.tsx
│   │   │   ├── RecordsTable.tsx
│   │   │   ├── StudyNotebook.tsx          # Observed vs. interpretation notes (localStorage)
│   │   │   └── InfoVisGuidePanel.tsx
│   │   └── ui/
│   │       └── SelectDropdown.tsx         # Custom searchable select component
│   └── lib/
│       ├── data/serverDatasetStore.ts     # Server memory cache for bundled dataset
│       ├── export/
│       │   ├── chartExport.ts             # PNG & SVG export helpers
│       │   └── chartAndReportExport.ts    # Legacy/helper export utilities
│       ├── geography/
│       │   ├── nutsCatalog.ts
│       │   └── nutsMatcher.ts
│       ├── pipeline/
│       │   ├── browserStreamPipeline.ts   # Client-side 1 MB CSV, wide TSV unpivot & XLSX ingestion
│       │   ├── csvParser.ts
│       │   ├── dimensionBuilder.ts
│       │   ├── filterAndAggregate.ts
│       │   ├── mapping.ts
│       │   └── validatorAndCleaner.ts
│       ├── report/generateReport.ts       # Dynamic editable report builder (.txt, .html, .doc)
│       └── types/data.ts
└── tests/
    ├── pipeline.test.ts                   # Unit tests (parsing, wide TSV header, cleaning, charts)
    └── bundledDataset.test.ts             # Integration test across 587,590 Eurostat rows
```

---

## Local Setup & Commands

### Prerequisites
- **Node.js 20+**

### Install & Run
```bash
npm install
npm run dev
```
Open [http://localhost:3000](http://localhost:3000). No `.env` file, database, or external API key is needed.

### Verification Checks
```bash
npm run typecheck   # tsc --noEmit
npm run lint        # ESLint
npm test            # Vitest (15 tests across 2 test files)
npm run build       # Next.js production build
```

---

## Planned Extensions
- **Version-Matched Choropleth Map:** Add bundled GISCO GeoJSON boundary geometries matched explicitly to NUTS 2024 vs. NUTS 2021 codes for spatial map comparisons.

---

## License

Released under the [MIT License](./LICENSE) — feel free to **star**, **fork**, and deploy your own instance.
