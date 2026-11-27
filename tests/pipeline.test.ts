import { describe, expect, it } from "vitest";
import {
  loadNutsCatalogs,
  matchGeoCode,
  validateDatasetGeography,
} from "@/lib/geography/nutsCatalog";
import {
  exportObservationsToCsv,
  parseCsvText,
  parseStrictNumber,
  parseTimeFields,
} from "@/lib/pipeline/csvParser";
import { executeExplorerQuery, ExplorerQuerySchema } from "@/lib/pipeline/filterAndAggregate";
import { detectEurostatWideTsvHeader } from "@/lib/pipeline/browserStreamPipeline";
import { runDataPipelineFromCsv } from "@/lib/pipeline/validatorAndCleaner";

const SAMPLE_VALID_CSV = [
  "\uFEFF freq , c_resid , nace_r2 , month , Month , unit , Unit of measure , geo , Geopolitical entity (reporting) , TIME_PERIOD , OBS_VALUE , OBS_FLAG , CONF_STATUS ",
  "A,TOTAL,I551-I553,M01,January,NR,Number,ITF1,Abruzzo,2024,100000,,",
  "A,TOTAL,I551-I553,M02,February,NR,Number,ITF1,Abruzzo,2024,0,,",
  "A,TOTAL,I551-I553,M03,March,NR,Number,ITF1,Abruzzo,2024,,,C",
  "A,DOM,I551-I553,M01,January,NR,Number,ITF1,Abruzzo,2024,60000,e,",
  "A,FOR,I551-I553,M01,January,NR,Number,ITF1,Abruzzo,2024,40000,u,",
  "A,TOTAL,I551-I553,M01,January,PCH_PRE,Percentage change on previous period,ITF1,Abruzzo,2024,-12.5,,",
  "A,TOTAL,I551-I553,M01,January,NR,Number,DE30,Berlin,2024,2500000,,",
  "A,TOTAL,I551-I553,M02,February,NR,Number,DE30,Berlin,2024,2400000,,",
  "A,TOTAL,I551-I553,M03,March,NR,Number,DE30,Berlin,2024,2800000,,",
  "A,TOTAL,I551-I553,M01,January,NR,Number,PT16,Centro (PT) (NUTS 2021),2022,300000,,",
  "A,TOTAL,I551-I553,M01,January,NR,Number,XX99,Unknown Test Region,2024,500,,",
  "A,TOTAL,I551-I553,TOTAL,Total,NR,Number,EU27_2020,European Union - 27 countries,2024,2900000000,,",
].join("\r\n");

describe("Layer 1: CSV parsing, strict numeric, and time parsing", () => {
  it("strips BOM, trims headers, and preserves raw strings", () => {
    const res = parseCsvText(SAMPLE_VALID_CSV);
    expect(res.parseErrors).toHaveLength(0);
    expect(res.normalizedHeaders[0]).toBe("freq");
    expect(res.originalHeaders[0]).toBe(" freq ");
    expect(res.rows).toHaveLength(12);
    expect(res.rows[0]?.raw["geo"]).toBe("ITF1");
  });

  it("distinguishes missing values from true zeros and rejects invalid numbers", () => {
    expect(parseStrictNumber("")).toEqual({ kind: "missing", value: null, raw: "" });
    expect(parseStrictNumber("   ")).toEqual({ kind: "missing", value: null, raw: "   " });
    expect(parseStrictNumber(":")).toEqual({ kind: "missing", value: null, raw: ":" });
    expect(parseStrictNumber("0")).toEqual({ kind: "valid", value: 0, raw: "0" });
    expect(parseStrictNumber("-12.5")).toEqual({ kind: "valid", value: -12.5, raw: "-12.5" });
    expect(parseStrictNumber("not-a-number").kind).toBe("invalid");
    expect(parseStrictNumber("NaN").kind).toBe("invalid");
  });

  it("parses both (TIME_PERIOD=YYYY, month=M01|TOTAL) and combined YYYY-MM", () => {
    const m = parseTimeFields("2024", "M07");
    expect(m.valid).toBe(true);
    expect(m.periodKey).toBe("2024-07");
    expect(m.monthNumber).toBe(7);

    const tot = parseTimeFields("2024", "TOTAL");
    expect(tot.valid).toBe(true);
    expect(tot.isAnnualTotal).toBe(true);
    expect(tot.periodKey).toBe("2024-TOTAL");

    const iso = parseTimeFields("2024-08");
    expect(iso.valid).toBe(true);
    expect(iso.monthCode).toBe("M08");
    expect(iso.periodKey).toBe("2024-08");

    expect(parseTimeFields("20XX", "M01").valid).toBe(false);
    expect(parseTimeFields("2024", "M13").valid).toBe(false);
  });
});

describe("Geography catalog & NUTS vintage matching", () => {
  const catalogs = loadNutsCatalogs();

  it("matches NUTS 2024, falls back to NUTS 2021 legacy, identifies EU27_2020, and reports unmatched codes", () => {
    expect(matchGeoCode("DE30", "Berlin", catalogs).status).toBe("matched_2024");
    expect(matchGeoCode("PT1A", "Grande Lisboa", catalogs).status).toBe("matched_2024");
    expect(matchGeoCode("PT16", "Centro (PT)", catalogs).status).toBe("matched_2021_legacy");
    expect(matchGeoCode("EU27_2020", "EU27", catalogs).status).toBe("supranational_aggregate");
    expect(matchGeoCode("XX99", "Unknown", catalogs).status).toBe("unmatched");
  });

  it("supports explicit manual fallback mapping for unmatched codes", () => {
    const manual = matchGeoCode("XX99", "Custom Region", catalogs, {
      XX99: { displayName: "Custom Mapped Region", countryCode: "IT", level: 2, notes: "Manual map" },
    });
    expect(manual.status).toBe("manual_mapped");
    expect(manual.displayName).toBe("Custom Mapped Region");
    expect(manual.countryCode).toBe("IT");
  });

  it("detects Netherlands 2023 NUTS 2021 + NUTS 2024 overlap warning", () => {
    const { summary } = validateDatasetGeography(
      [
        { code: "NL31", sourceLabel: "Utrecht (NUTS 2021)", years: [2022, 2023], rowCount: 24 },
        { code: "NL35", sourceLabel: "Utrecht", years: [2023, 2024], rowCount: 24 },
      ],
      null,
      catalogs
    );
    expect(summary.declaredVintage).toBeNull();
    expect(summary.matchedPrimary2024Count).toBe(1);
    expect(summary.matchedFallback2021Count).toBe(1);
    expect(summary.overlapWarnings).toHaveLength(1);
    expect(summary.overlapWarnings[0]?.countryCode).toBe("NL");
    expect(summary.overlapWarnings[0]?.year).toBe(2023);
  });
});

describe("Layers 2–3: Validation, duplicate detection, flags, and error handling", () => {
  it("rejects CSV missing required columns with clear diagnostics", () => {
    const badCsv = "country,year,nights\nIT,2024,1000\n";
    const result = runDataPipelineFromCsv(badCsv, {
      datasetId: "bad",
      sourceFileName: "bad.csv",
      sourceFileSizeBytes: badCsv.length,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.missingRequiredColumns).toEqual(["geo", "TIME_PERIOD", "OBS_VALUE"]);
    }
  });

  it("preserves true zeros, confidential nulls, status flags, and never misclassifies distinct dimensions as duplicates", () => {
    const result = runDataPipelineFromCsv(SAMPLE_VALID_CSV, {
      datasetId: "sample",
      sourceFileName: "sample.csv",
      sourceFileSizeBytes: SAMPLE_VALID_CSV.length,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const qr = result.qualityReport;
    expect(qr.totalSourceRows).toBe(12);
    expect(qr.validCanonicalRows).toBe(12);
    expect(qr.duplicateKeyRows).toBe(0);
    expect(qr.missingValueRows).toBe(1);
    expect(qr.trueZeroRows).toBe(1);
    expect(qr.negativeValueRows).toBe(1);
    expect(qr.confRowsByCode["C"]?.count).toBe(1);
    expect(qr.flaggedRowsByCode["e"]?.count).toBe(1);
    expect(qr.flaggedRowsByCode["u"]?.count).toBe(1);
    expect(qr.geoValidation.unmatchedCount).toBe(1);
    expect(qr.geoValidation.matchedFallback2021Count).toBe(1);
    expect(qr.geoValidation.supranationalAggregateCount).toBe(1);
  });

  it("detects true duplicate composite keys and drops rows with non-numeric values", () => {
    const dupCsv = [
      "c_resid,month,unit,geo,TIME_PERIOD,OBS_VALUE",
      "TOTAL,M01,NR,ITF1,2024,100",
      "TOTAL,M01,NR,ITF1,2024,100",
      "TOTAL,M02,NR,ITF1,2024,BAD_NUM",
    ].join("\n");
    const result = runDataPipelineFromCsv(dupCsv, {
      datasetId: "dup",
      sourceFileName: "dup.csv",
      sourceFileSizeBytes: dupCsv.length,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.qualityReport.duplicateKeyRows).toBe(1);
    expect(result.qualityReport.invalidNumericRows).toBe(1);
    expect(result.qualityReport.droppedInvalidRows).toBe(1);
  });
});

describe("Layer 4: Filtering, honest gap handling, suitability gating, and CSV export", () => {
  const pipe = runDataPipelineFromCsv(SAMPLE_VALID_CSV, {
    datasetId: "sample",
    sourceFileName: "sample.csv",
    sourceFileSizeBytes: SAMPLE_VALID_CSV.length,
  });
  if (!pipe.ok) throw new Error("Sample pipeline failed");

  it("keeps confidential observations as null gaps and preserves true zero separately in monthly line series", () => {
    const q = ExplorerQuerySchema.parse({
      countries: ["IT", "DE"],
      nutsLevel: 2,
      regions: ["ITF1", "DE30"],
      years: [2024],
      months: ["M01", "M02", "M03"],
      unit: "NR",
      cResid: "TOTAL",
      comparisonMode: "places",
    });
    const res = executeExplorerQuery(pipe.observations, q);
    expect(res.lineChart.series).toHaveLength(2);

    const abruzzo = res.lineChart.series.find((s) => s.geoCode === "ITF1");
    expect(abruzzo).toBeDefined();
    expect(abruzzo?.points[0]?.value).toBe(100000);
    expect(abruzzo?.points[1]?.value).toBe(0);
    expect(abruzzo?.points[1]?.isTrueZero).toBe(true);
    expect(abruzzo?.points[2]?.value).toBeNull();
    expect(abruzzo?.points[2]?.confStatus).toBe("C");
    expect(abruzzo?.points[2]?.isTrueZero).toBe(false);
  });

  it("enables stacked bars for additive NR (DOM vs FOR) and blocks stacked bars for non-additive PCH_PRE", () => {
    const qNr = ExplorerQuerySchema.parse({
      countries: ["IT"],
      nutsLevel: 2,
      regions: ["ITF1"],
      years: [2024],
      months: ["M01"],
      unit: "NR",
      cResid: "TOTAL",
      comparisonMode: "places",
    });
    const resNr = executeExplorerQuery(pipe.observations, qNr);
    expect(resNr.breakdownChart.canStack).toBe(true);
    const stackedNr = resNr.recommendations.find((r) => r.idiom === "stacked-bar");
    expect(stackedNr?.status).toBe("available");

    const qPch = ExplorerQuerySchema.parse({
      ...qNr,
      unit: "PCH_PRE",
    });
    const resPch = executeExplorerQuery(pipe.observations, qPch);
    expect(resPch.breakdownChart.canStack).toBe(false);
    const stackedPch = resPch.recommendations.find((r) => r.idiom === "stacked-bar");
    expect(stackedPch?.status).toBe("disabled");
  });

  it("exports filtered observations to CSV without converting null to 0", () => {
    const q = ExplorerQuerySchema.parse({
      countries: ["IT"],
      nutsLevel: 2,
      regions: ["ITF1"],
      years: [2024],
      months: ["M01", "M02", "M03"],
      unit: "NR",
      cResid: "TOTAL",
    });
    const res = executeExplorerQuery(pipe.observations, q);
    const csvOut = exportObservationsToCsv(res.table.rows);
    const lines = csvOut.trim().split(/\r?\n/);
    expect(lines).toHaveLength(4);
    expect(lines[3]).toContain(",2024-03,TOTAL,Total (DOM + FOR),NR,Number,,false,,,C,confidential");
    expect(lines[2]).toContain(",2024-02,TOTAL,Total (DOM + FOR),NR,Number,0,true,,,,");
  });

  it("filters table records to chartLimit when chartLimit is specified", () => {
    // Multi-place query with chartLimit
    const qAll = ExplorerQuerySchema.parse({
      countries: ["IT"],
      nutsLevel: 2,
      regions: ["ITF1", "ITF2"],
      years: [2024],
      months: ["M01", "M02", "M03"],
      unit: "NR",
      cResid: "TOTAL",
      chartLimit: 1,
    });
    const res = executeExplorerQuery(pipe.observations, qAll);
    // Even though 2 regions are selected, table rows are scoped to top 1 region
    const tableGeos = new Set(res.table.rows.map((r) => r.geoCode));
    expect(tableGeos.size).toBe(1);
    expect(res.table.totalRows).toBe(3); // only 3 records for that 1 region
  });

  it("filters table records by tableSearch without reducing chart periods", () => {
    const qSearch = ExplorerQuerySchema.parse({
      countries: ["IT"],
      nutsLevel: 2,
      regions: ["ITF1"],
      years: [2024],
      months: ["M01", "M02", "M03"],
      unit: "NR",
      cResid: "TOTAL",
      tableSearch: "2024-02",
    });
    const res = executeExplorerQuery(pipe.observations, qSearch);
    // Line chart still covers all 3 months
    expect(res.lineChart.periods).toHaveLength(3);
    // Table is scoped to the searched period
    expect(res.table.rows).toHaveLength(1);
    expect(res.table.rows[0]?.periodKey).toBe("2024-02");
    expect(res.table.totalRows).toBe(1);
  });

  it("detects Eurostat wide TSV headers and builds unpivot mapping", () => {
    const spec = detectEurostatWideTsvHeader([
      "freq,worktime,wstatus,sex,nace_r2,geo\\TIME_PERIOD",
      "2023 ",
      "2024 ",
    ]);
    expect(spec).not.toBeNull();
    if (!spec) return;
    expect(spec.dimNames).toEqual(["freq", "worktime", "wstatus", "sex", "nace_r2", "geo"]);
    expect(spec.geoColumn).toBe("geo");
    expect(spec.timeHeaders).toEqual(["2023", "2024"]);
    expect(spec.mapping.categoryDimensions?.[0]?.codeColumn).toBe("__dim_slice");
  });
});
