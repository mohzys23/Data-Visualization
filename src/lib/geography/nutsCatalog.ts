import fs from "node:fs";
import path from "node:path";
import type { ManualGeoMappingEntry, NutsCatalogFile } from "@/lib/types/data";
import {
  buildCatalogMetadataSummary,
  buildLoadedNutsCatalogs,
  matchGeoCode as matchGeoCodePure,
  NUTS_LEVEL_DESCRIPTIONS,
  validateDatasetGeography as validateDatasetGeographyPure,
  type DatasetGeoObservationSummary,
  type LoadedNutsCatalogs,
} from "@/lib/geography/nutsMatcher";

export { NUTS_LEVEL_DESCRIPTIONS, buildCatalogMetadataSummary, buildLoadedNutsCatalogs };
export type { DatasetGeoObservationSummary, LoadedNutsCatalogs };

let cachedCatalogs: LoadedNutsCatalogs | null = null;

function readCatalogFile(fileName: string): NutsCatalogFile {
  const fullPath = path.join(process.cwd(), "data", "geography", fileName);
  const raw = fs.readFileSync(fullPath, "utf-8");
  return JSON.parse(raw) as NutsCatalogFile;
}

/**
 * Loads and caches official Eurostat GISCO NUTS 2024 (primary) and
 * NUTS 2021 (legacy fallback) catalogs from bundled JSON files on the server.
 */
export function loadNutsCatalogs(): LoadedNutsCatalogs {
  if (cachedCatalogs) return cachedCatalogs;
  const primary2024 = readCatalogFile("nuts-2024.json");
  const fallback2021 = readCatalogFile("nuts-2021.json");
  cachedCatalogs = buildLoadedNutsCatalogs(primary2024, fallback2021);
  return cachedCatalogs;
}

export function matchGeoCode(
  codeRaw: string,
  sourceLabelRaw = "",
  catalogs: LoadedNutsCatalogs = loadNutsCatalogs(),
  manualMappings: Record<string, ManualGeoMappingEntry> = {}
) {
  return matchGeoCodePure(codeRaw, sourceLabelRaw, catalogs, manualMappings);
}

export function validateDatasetGeography(
  geoEntries: DatasetGeoObservationSummary[],
  declaredVintage: string | null = null,
  catalogs: LoadedNutsCatalogs = loadNutsCatalogs(),
  manualMappings: Record<string, ManualGeoMappingEntry> = {}
) {
  return validateDatasetGeographyPure(geoEntries, declaredVintage, catalogs, manualMappings);
}

export function getCatalogMetadataSummary(catalogs: LoadedNutsCatalogs = loadNutsCatalogs()) {
  return buildCatalogMetadataSummary(catalogs);
}
