import { getMeasureUnitMeta } from "@/lib/pipeline/mapping";
import type {
  CanonicalObservation,
  CountryOption,
  DatasetColumnMapping,
  DimensionCatalog,
  NutsLevel,
  RegionOption,
} from "@/lib/types/data";

/**
 * Pure, browser- & server-safe builder that derives countries, NUTS levels,
 * regions, years, months, units, and categories strictly from loaded observations.
 */
export function buildDimensionCatalog(
  observations: CanonicalObservation[],
  mapping: DatasetColumnMapping
): DimensionCatalog {
  const countryMap = new Map<
    string,
    {
      code: string;
      name: string;
      levels: Set<NutsLevel>;
      years: Set<number>;
      regionsByLevel: Map<number, Set<string>>;
      hasLegacy: boolean;
    }
  >();

  const regionMap = new Map<
    string,
    {
      code: string;
      displayName: string;
      sourceLabel: string;
      countryCode: string | null;
      countryName: string | null;
      level: NutsLevel | null;
      parentCode: string | null;
      matchStatus: CanonicalObservation["geoMatchStatus"];
      matchedVintage: string | null;
      years: Set<number>;
      observationCount: number;
    }
  >();

  const allLevels = new Set<NutsLevel>();
  const allYears = new Set<number>();
  const monthMap = new Map<
    string,
    { code: string; label: string; monthNumber: number | null; isAnnualTotal: boolean }
  >();
  const unitMap = new Map<string, string>();
  const unitNonNullCounts = new Map<string, number>();
  const categoryOptionsMap: Record<string, Map<string, string>> = {};
  const categoryNonNullCounts: Record<string, Map<string, number>> = {};
  for (const dim of mapping.categoryDimensions) {
    categoryOptionsMap[dim.key] = new Map<string, string>();
    categoryNonNullCounts[dim.key] = new Map<string, number>();
  }

  for (const obs of observations) {
    allYears.add(obs.year);
    if (!monthMap.has(obs.monthCode)) {
      monthMap.set(obs.monthCode, {
        code: obs.monthCode,
        label: obs.monthLabel,
        monthNumber: obs.monthNumber,
        isAnnualTotal: obs.isAnnualTotal,
      });
    }
    if (!unitMap.has(obs.unitCode)) {
      unitMap.set(obs.unitCode, obs.unitLabel);
    }
    if (obs.value !== null) {
      unitNonNullCounts.set(obs.unitCode, (unitNonNullCounts.get(obs.unitCode) ?? 0) + 1);
    }

    for (const dim of mapping.categoryDimensions) {
      const code = obs.categories[dim.key];
      if (code) {
        categoryOptionsMap[dim.key]?.set(code, obs.categoryLabels[dim.key] ?? code);
        if (obs.value !== null) {
          const countMap = categoryNonNullCounts[dim.key];
          countMap?.set(code, (countMap.get(code) ?? 0) + 1);
        }
      }
    }

    if (obs.nutsLevel !== null) {
      allLevels.add(obs.nutsLevel);
    }

    if (obs.countryCode) {
      let c = countryMap.get(obs.countryCode);
      if (!c) {
        c = {
          code: obs.countryCode,
          name: obs.countryName ?? obs.countryCode,
          levels: new Set<NutsLevel>(),
          years: new Set<number>(),
          regionsByLevel: new Map<number, Set<string>>(),
          hasLegacy: false,
        };
        countryMap.set(obs.countryCode, c);
      }
      c.years.add(obs.year);
      if (obs.nutsLevel !== null) {
        c.levels.add(obs.nutsLevel);
        const set = c.regionsByLevel.get(obs.nutsLevel) ?? new Set<string>();
        set.add(obs.geoCode);
        c.regionsByLevel.set(obs.nutsLevel, set);
      }
      if (obs.geoMatchStatus === "matched_2021_legacy") {
        c.hasLegacy = true;
      }
    }

    let r = regionMap.get(obs.geoCode);
    if (!r) {
      r = {
        code: obs.geoCode,
        displayName: obs.geoLabel,
        sourceLabel: obs.sourceGeoLabel,
        countryCode: obs.countryCode,
        countryName: obs.countryName,
        level: obs.nutsLevel,
        parentCode: obs.parentGeoCode,
        matchStatus: obs.geoMatchStatus,
        matchedVintage: obs.geoVintageMatched,
        years: new Set<number>(),
        observationCount: 0,
      };
      regionMap.set(obs.geoCode, r);
    }
    r.years.add(obs.year);
    r.observationCount++;
  }

  const countries: CountryOption[] = Array.from(countryMap.values())
    .map((c) => ({
      code: c.code,
      name: c.name,
      availableLevels: Array.from(c.levels).sort((a, b) => a - b),
      availableYears: Array.from(c.years).sort((a, b) => a - b),
      regionCountsByLevel: Object.fromEntries(
        Array.from(c.regionsByLevel.entries()).map(([lvl, set]) => [lvl, set.size])
      ),
      hasLegacyNutsCodes: c.hasLegacy,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const regions: RegionOption[] = Array.from(regionMap.values())
    .map((r) => ({
      code: r.code,
      displayName: r.displayName,
      sourceLabel: r.sourceLabel,
      countryCode: r.countryCode,
      countryName: r.countryName,
      level: r.level,
      parentCode: r.parentCode,
      matchStatus: r.matchStatus,
      matchedVintage: r.matchedVintage,
      availableYears: Array.from(r.years).sort((a, b) => a - b),
      observationCount: r.observationCount,
    }))
    .sort((a, b) => a.code.localeCompare(b.code));

  const months = Array.from(monthMap.values()).sort((a, b) => {
    if (a.isAnnualTotal && !b.isAnnualTotal) return 1;
    if (!a.isAnnualTotal && b.isAnnualTotal) return -1;
    return (a.monthNumber ?? 99) - (b.monthNumber ?? 99);
  });

  const preferredUnitOrder = ["NR", "P_THAB", "P_KM2", "PC_TOT", "PCH_PRE"];
  const units = Array.from(unitMap.entries())
    .map(([code, label]) => getMeasureUnitMeta(code, label))
    .sort((a, b) => {
      const ia = preferredUnitOrder.indexOf(a.code);
      const ib = preferredUnitOrder.indexOf(b.code);
      if (ia !== -1 || ib !== -1) {
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      }
      const ca = unitNonNullCounts.get(a.code) ?? 0;
      const cb = unitNonNullCounts.get(b.code) ?? 0;
      if (ca !== cb) return cb - ca;
      return a.code.localeCompare(b.code);
    });

  const broadTokenScore = (code: string): number => {
    const parts = code.split(/\s*·\s*/).map((s) => s.trim().toUpperCase());
    let score = 0;
    for (const part of parts) {
      if (part === "TOTAL" || part === "TOT" || part === "ALL") score += 3;
      else if (part === "EMP" || part === "FT" || part === "SAL" || part === "NR") score += 1;
    }
    return score;
  };

  const categories: DimensionCatalog["categories"] = {};
  for (const dim of mapping.categoryDimensions) {
    const map = categoryOptionsMap[dim.key] ?? new Map<string, string>();
    const countMap = categoryNonNullCounts[dim.key] ?? new Map<string, number>();
    const order = ["TOTAL", "DOM", "FOR"];
    const options = Array.from(map.entries())
      .map(([code, label]) => ({ code, label, nonNullCount: countMap.get(code) ?? 0 }))
      .sort((a, b) => {
        const ia = order.indexOf(a.code);
        const ib = order.indexOf(b.code);
        if (ia !== -1 || ib !== -1) {
          return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
        }
        if ((a.nonNullCount > 0) !== (b.nonNullCount > 0)) {
          return a.nonNullCount > 0 ? -1 : 1;
        }
        const sa = broadTokenScore(a.code);
        const sb = broadTokenScore(b.code);
        if (sa !== sb) return sb - sa;
        if (a.nonNullCount !== b.nonNullCount) return b.nonNullCount - a.nonNullCount;
        return a.code.localeCompare(b.code);
      });
    categories[dim.key] = {
      displayName: dim.displayName,
      totalCode: dim.totalCode,
      options,
    };
  }

  return {
    countries,
    regions,
    availableLevels: Array.from(allLevels).sort((a, b) => a - b),
    years: Array.from(allYears).sort((a, b) => a - b),
    months,
    units,
    categories,
  };
}
