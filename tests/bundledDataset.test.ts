import { describe, expect, it } from "vitest";
import { getDefaultDataset } from "@/lib/data/serverDatasetStore";
import { executeExplorerQuery, ExplorerQuerySchema } from "@/lib/pipeline/filterAndAggregate";

describe("Bundled Eurostat tour_occ_nin2m lossless dataset integration", () => {
  const ds = getDefaultDataset();

  it("loads all 587,590 rows with exact audited quality counts and GISCO NUTS matching", () => {
    const qr = ds.qualityReport;
    expect(qr.totalSourceRows).toBe(587590);
    expect(qr.validCanonicalRows).toBe(587590);
    expect(qr.droppedInvalidRows).toBe(0);
    expect(qr.duplicateKeyRows).toBe(0);
    expect(qr.missingValueRows).toBe(10866);
    expect(qr.trueZeroRows).toBe(926);
    expect(qr.confRowsByCode["C"]?.count).toBe(10336);
    expect(qr.flaggedRowsByCode["e"]?.count).toBe(9289);
    expect(qr.flaggedRowsByCode["u"]?.count).toBe(1184);

    expect(qr.geoValidation.totalDistinctGeoCodes).toBe(827);
    expect(qr.geoValidation.matchedPrimary2024Count).toBe(821);
    expect(qr.geoValidation.matchedFallback2021Count).toBe(5);
    expect(qr.geoValidation.supranationalAggregateCount).toBe(1);
    expect(qr.geoValidation.unmatchedCount).toBe(0);
    expect(
      qr.geoValidation.overlapWarnings.some((w) => w.countryCode === "NL" && w.year === 2023)
    ).toBe(true);

    expect(ds.dimensions.countries).toHaveLength(35);
    expect(ds.dimensions.years).toEqual([2020, 2021, 2022, 2023, 2024, 2025]);
    expect(ds.dimensions.units.map((u) => u.code)).toContain("NR");
    expect(ds.dimensions.units.map((u) => u.code)).toContain("PCH_PRE");
  });

  it("executes multi-country NUTS 2 comparison query across DE, ES, FR, IT dynamically", () => {
    const query = ExplorerQuerySchema.parse({
      countries: ["DE", "ES", "FR", "IT"],
      nutsLevel: 2,
      regions: ["DE30", "ES51", "FR10", "ITC4"],
      years: [2023, 2024],
      months: ["M01", "M02", "M03", "M04", "M05", "M06", "M07", "M08", "M09", "M10", "M11", "M12"],
      unit: "NR",
      cResid: "TOTAL",
      comparisonMode: "places",
    });

    const res = executeExplorerQuery(ds.observations, query);
    expect(res.lineChart.series).toHaveLength(4);
    expect(res.lineChart.periods).toHaveLength(24);
    expect(res.summary.totalMatchingRows).toBe(96);
    expect(res.barChart.items).toHaveLength(4);
    expect(res.breakdownChart.canStack).toBe(true);
  });
});
