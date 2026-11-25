import type {
  GeoMatchResult,
  GeoValidationSummary,
  GeoVintageOverlapWarning,
  ManualGeoMappingEntry,
  NutsCatalogEntry,
  NutsCatalogFile,
  NutsLevel,
} from "@/lib/types/data";

/** Authoritative Eurostat NUTS statistical level explanations (not administrative equivalents). */
export const NUTS_LEVEL_DESCRIPTIONS: Record<
  NutsLevel,
  { label: string; shortLabel: string; description: string }
> = {
  0: {
    label: "NUTS 0 — Country level",
    shortLabel: "NUTS 0",
    description:
      "National statistical units (EU Member States, EFTA, and candidate countries). Statistical units are not identical to domestic political subdivisions.",
  },
  1: {
    label: "NUTS 1 — Major socio-economic regions",
    shortLabel: "NUTS 1",
    description:
      "Large macro-regional statistical units (roughly 3–7 million inhabitants). In smaller countries (e.g., Cyprus, Estonia, Luxembourg), NUTS 1 coincides with the country.",
  },
  2: {
    label: "NUTS 2 — Basic regions",
    shortLabel: "NUTS 2",
    description:
      "Basic statistical regions used for EU cohesion policy (roughly 800k–3 million inhabitants). They may differ from everyday provinces, states, or regions.",
  },
  3: {
    label: "NUTS 3 — Small statistical regions",
    shortLabel: "NUTS 3",
    description:
      "Smaller statistical units (roughly 150k–800k inhabitants). In this dataset, NUTS 3 is reported only for 19 countries and only from 2024 onwards.",
  },
};

const KNOWN_SUPRANATIONAL_AGGREGATES: Record<string, { displayName: string; note: string }> = {
  EU27_2020: {
    displayName: "European Union – 27 countries (from 2020)",
    note: "Eurostat supranational EU-27 aggregate, not a NUTS 0–3 statistical region.",
  },
  EU28: {
    displayName: "European Union – 28 countries (2013–2020)",
    note: "Historical Eurostat supranational aggregate, not a NUTS 0–3 statistical region.",
  },
  EA20: {
    displayName: "Euro area – 20 countries (from 2023)",
    note: "Eurostat monetary union aggregate, not a NUTS 0–3 statistical region.",
  },
  EA19: {
    displayName: "Euro area – 19 countries (2015–2022)",
    note: "Historical Eurostat monetary union aggregate, not a NUTS 0–3 statistical region.",
  },
};

export interface LoadedNutsCatalogs {
  primary2024: NutsCatalogFile;
  fallback2021: NutsCatalogFile;
  byCode2024: Map<string, NutsCatalogEntry>;
  byCode2021: Map<string, NutsCatalogEntry>;
}

/** Builds indexed lookup maps from parsed GISCO NUTS 2024 & 2021 JSON catalogs (browser- & server-safe). */
export function buildLoadedNutsCatalogs(
  primary2024: NutsCatalogFile,
  fallback2021: NutsCatalogFile
): LoadedNutsCatalogs {
  const byCode2024 = new Map<string, NutsCatalogEntry>();
  for (const entry of primary2024.entries) {
    byCode2024.set(entry.code, entry);
  }

  const byCode2021 = new Map<string, NutsCatalogEntry>();
  for (const entry of fallback2021.entries) {
    byCode2021.set(entry.code, entry);
  }

  return {
    primary2024,
    fallback2021,
    byCode2024,
    byCode2021,
  };
}

/**
 * Matches a single geographic code against NUTS 2024, NUTS 2021 legacy fallback,
 * known Eurostat supranational aggregates, and optional manual fallback mappings.
 */
export function matchGeoCode(
  codeRaw: string,
  sourceLabelRaw = "",
  catalogs: LoadedNutsCatalogs,
  manualMappings: Record<string, ManualGeoMappingEntry> = {}
): GeoMatchResult {
  const code = codeRaw.trim();
  const sourceLabel = sourceLabelRaw.trim() || code;

  const hit2024 = catalogs.byCode2024.get(code);
  if (hit2024) {
    return {
      code,
      sourceLabel,
      status: "matched_2024",
      matchedVintage: catalogs.primary2024.vintage,
      displayName: hit2024.displayName,
      nameLatin: hit2024.nameLatin,
      countryCode: hit2024.countryCode,
      countryNameEn: hit2024.countryNameEn,
      level: hit2024.level,
      parentCode: hit2024.parentCode,
      note: null,
    };
  }

  const hit2021 = catalogs.byCode2021.get(code);
  if (hit2021) {
    return {
      code,
      sourceLabel,
      status: "matched_2021_legacy",
      matchedVintage: catalogs.fallback2021.vintage,
      displayName: `${hit2021.displayName} (NUTS 2021)`,
      nameLatin: hit2021.nameLatin,
      countryCode: hit2021.countryCode,
      countryNameEn: hit2021.countryNameEn,
      level: hit2021.level,
      parentCode: hit2021.parentCode,
      note: "Legacy NUTS 2021 code not present in NUTS 2024 due to regional boundary revision.",
    };
  }

  const supra = KNOWN_SUPRANATIONAL_AGGREGATES[code];
  if (supra) {
    return {
      code,
      sourceLabel,
      status: "supranational_aggregate",
      matchedVintage: null,
      displayName: supra.displayName,
      nameLatin: null,
      countryCode: null,
      countryNameEn: null,
      level: null,
      parentCode: null,
      note: supra.note,
    };
  }

  const manual = manualMappings[code];
  if (manual) {
    return {
      code,
      sourceLabel,
      status: "manual_mapped",
      matchedVintage: "Manual mapping",
      displayName: manual.displayName,
      nameLatin: manual.displayName,
      countryCode: manual.countryCode,
      countryNameEn: manual.countryCode
        ? (catalogs.byCode2024.get(manual.countryCode)?.displayName ?? manual.countryCode)
        : null,
      level: manual.level,
      parentCode: null,
      note: manual.notes ?? "Resolved via user-supplied manual fallback mapping.",
    };
  }

  return {
    code,
    sourceLabel,
    status: "unmatched",
    matchedVintage: null,
    displayName: sourceLabel,
    nameLatin: null,
    countryCode: null,
    countryNameEn: null,
    level: null,
    parentCode: null,
    note: "Unmatched geographic code: not found in GISCO NUTS 2024, NUTS 2021, or known Eurostat aggregates.",
  };
}

export interface DatasetGeoObservationSummary {
  code: string;
  sourceLabel: string;
  years: number[];
  rowCount: number;
}

/**
 * Validates all unique geographic codes found in a dataset against GISCO NUTS 2024 + 2021,
 * reports unknown/legacy/supranational codes, and detects vintage overlap years within countries.
 */
export function validateDatasetGeography(
  geoEntries: DatasetGeoObservationSummary[],
  declaredVintage: string | null = null,
  catalogs: LoadedNutsCatalogs,
  manualMappings: Record<string, ManualGeoMappingEntry> = {}
): {
  summary: GeoValidationSummary;
  matchesByCode: Map<string, GeoMatchResult>;
} {
  const matchesByCode = new Map<string, GeoMatchResult>();
  let matchedPrimary2024Count = 0;
  let matchedFallback2021Count = 0;
  let supranationalAggregateCount = 0;
  let manualMappedCount = 0;
  let unmatchedCount = 0;

  const legacyCodes: GeoValidationSummary["legacyCodes"] = [];
  const supranationalCodes: GeoValidationSummary["supranationalCodes"] = [];
  const unmatchedCodes: GeoValidationSummary["unmatchedCodes"] = [];

  const legacyByCountryYear = new Map<string, string[]>();
  const nuts2024OnlyByCountryYear = new Map<string, string[]>();

  for (const item of geoEntries) {
    const match = matchGeoCode(item.code, item.sourceLabel, catalogs, manualMappings);
    matchesByCode.set(item.code, match);

    if (match.status === "matched_2024") {
      matchedPrimary2024Count++;
      const is2024Only = !catalogs.byCode2021.has(item.code);
      if (is2024Only && match.countryCode && match.level === 2) {
        for (const y of item.years) {
          const k = `${match.countryCode}:${y}`;
          const list = nuts2024OnlyByCountryYear.get(k) ?? [];
          list.push(item.code);
          nuts2024OnlyByCountryYear.set(k, list);
        }
      }
    } else if (match.status === "matched_2021_legacy") {
      matchedFallback2021Count++;
      legacyCodes.push({
        code: item.code,
        sourceLabel: item.sourceLabel,
        countryCode: match.countryCode,
        years: [...item.years].sort((a, b) => a - b),
        matchedVintage: match.matchedVintage ?? catalogs.fallback2021.vintage,
      });
      if (match.countryCode) {
        for (const y of item.years) {
          const k = `${match.countryCode}:${y}`;
          const list = legacyByCountryYear.get(k) ?? [];
          list.push(item.code);
          legacyByCountryYear.set(k, list);
        }
      }
    } else if (match.status === "supranational_aggregate") {
      supranationalAggregateCount++;
      supranationalCodes.push({
        code: item.code,
        sourceLabel: item.sourceLabel,
        years: [...item.years].sort((a, b) => a - b),
        note: match.note ?? "Supranational aggregate.",
      });
    } else if (match.status === "manual_mapped") {
      manualMappedCount++;
    } else {
      unmatchedCount++;
      unmatchedCodes.push({
        code: item.code,
        sourceLabel: item.sourceLabel,
        rowCount: item.rowCount,
      });
    }
  }

  const overlapWarnings: GeoVintageOverlapWarning[] = [];
  for (const [key, legList] of legacyByCountryYear.entries()) {
    const currList = nuts2024OnlyByCountryYear.get(key);
    if (currList && currList.length > 0) {
      const [countryCode, yearStr] = key.split(":");
      const year = Number(yearStr);
      const countryName =
        (countryCode ? catalogs.byCode2024.get(countryCode)?.displayName : undefined) ??
        countryCode ??
        "Unknown";
      overlapWarnings.push({
        countryCode: countryCode ?? "",
        countryName,
        year,
        legacyCodes: [...legList].sort(),
        currentCodes: [...currList].sort(),
        message: `${countryName} (${countryCode}) contains both NUTS 2021 legacy codes (${legList.join(", ")}) and NUTS 2024 replacement codes (${currList.join(", ")}) in ${year}. Avoid summing all NUTS 2 regions together for ${year} to prevent double-counting.`,
      });
    }
  }

  let inferredVintageNote: string;
  if (declaredVintage) {
    inferredVintageNote = `Dataset declares ${declaredVintage}.`;
  } else if (matchedPrimary2024Count > 0 && matchedFallback2021Count > 0) {
    inferredVintageNote = `Dataset does not explicitly declare a NUTS vintage. Matching against GISCO catalogs shows a mixed classification: ${matchedPrimary2024Count} codes match NUTS 2024 (primary) and ${matchedFallback2021Count} legacy codes match NUTS 2021 only.`;
  } else if (matchedPrimary2024Count > 0) {
    inferredVintageNote = `Dataset does not explicitly declare a NUTS vintage. Matched ${matchedPrimary2024Count} of ${geoEntries.length} distinct codes against GISCO NUTS 2024 (inferred, not guaranteed exact).`;
  } else {
    inferredVintageNote =
      "Dataset NUTS vintage is unknown and could not be matched to GISCO NUTS 2024 or 2021.";
  }

  return {
    summary: {
      declaredVintage,
      inferredVintageNote,
      primaryCatalogVintage: catalogs.primary2024.vintage,
      fallbackCatalogVintage: catalogs.fallback2021.vintage,
      totalDistinctGeoCodes: geoEntries.length,
      matchedPrimary2024Count,
      matchedFallback2021Count,
      supranationalAggregateCount,
      manualMappedCount,
      unmatchedCount,
      legacyCodes: legacyCodes.sort((a, b) => a.code.localeCompare(b.code)),
      supranationalCodes: supranationalCodes.sort((a, b) => a.code.localeCompare(b.code)),
      unmatchedCodes: unmatchedCodes.sort((a, b) => a.code.localeCompare(b.code)),
      overlapWarnings: overlapWarnings.sort(
        (a, b) => a.countryCode.localeCompare(b.countryCode) || a.year - b.year
      ),
    },
    matchesByCode,
  };
}

export function buildCatalogMetadataSummary(catalogs: LoadedNutsCatalogs) {
  return {
    primary: {
      vintage: catalogs.primary2024.vintage,
      authority: catalogs.primary2024.authority,
      sourceUrl: catalogs.primary2024.sourceUrl,
      fetchedAt: catalogs.primary2024.fetchedAt,
      entryCount: catalogs.primary2024.entryCount,
      levelCounts: catalogs.primary2024.levelCounts,
    },
    fallback: {
      vintage: catalogs.fallback2021.vintage,
      authority: catalogs.fallback2021.authority,
      sourceUrl: catalogs.fallback2021.sourceUrl,
      fetchedAt: catalogs.fallback2021.fetchedAt,
      entryCount: catalogs.fallback2021.entryCount,
      levelCounts: catalogs.fallback2021.levelCounts,
    },
    levelDescriptions: NUTS_LEVEL_DESCRIPTIONS,
  };
}
