import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import type { DatasetColumnMapping } from "@/lib/types/data";
import { getCatalogMetadataSummary, loadNutsCatalogs } from "@/lib/geography/nutsCatalog";
import { COMPACT_EUROSTAT_MAPPING } from "@/lib/pipeline/mapping";
import {
  runDataPipelineFromCsv,
  type PipelineResult,
  type PipelineSuccessResult,
} from "@/lib/pipeline/validatorAndCleaner";

export const DEFAULT_DATASET_ID = "eurostat-tour-occ-nin2m";
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 4.0 MB (safely below Vercel's 4.5 MB request body limit)

interface CompactMetaFile {
  sourceFileName: string;
  sourceFileSizeBytes: number;
  compactFileName: string;
  compactFileSizeBytes: number;
  generatedAt: string;
  sourceHeaders: string[];
  emptyColumnsCount: Record<string, number>;
  rowCount: number;
  missingObsCount: number;
  trueZeroCount: number;
  flagCounts: Record<string, number>;
  confCounts: Record<string, number>;
  structureMeta: {
    structure: string;
    structureId: string;
    structureName: string;
    freq: string;
    freqLabel: string;
    naceR2: string;
    naceR2Label: string;
  };
  dictionaries: {
    geoLabels: Record<string, string>;
    unitLabels: Record<string, string>;
    residenceLabels: Record<string, string>;
    monthLabels: Record<string, string>;
    flagLabels: Record<string, string>;
    confLabels: Record<string, string>;
  };
}

interface DatasetStoreState {
  defaultDataset: PipelineSuccessResult | null;
  uploadedDatasets: Map<string, { dataset: PipelineSuccessResult; createdAt: number }>;
}

const globalStoreKey = "__euTourismDatasetStore__";
const store: DatasetStoreState =
  (globalThis as unknown as Record<string, DatasetStoreState>)[globalStoreKey] ??
  ((globalThis as unknown as Record<string, DatasetStoreState>)[globalStoreKey] = {
    defaultDataset: null,
    uploadedDatasets: new Map(),
  });

export function getDefaultDataset(): PipelineSuccessResult {
  if (store.defaultDataset) return store.defaultDataset;

  const procDir = path.join(process.cwd(), "data", "processed");
  const compactPath = path.join(procDir, "tour_occ_nin2m.compact.csv.gz");
  const metaPath = path.join(procDir, "tour_occ_nin2m.meta.json");

  if (!fs.existsSync(compactPath) || !fs.existsSync(metaPath)) {
    throw new Error(
      "Bundled dataset artifacts not found. Run `npm run data:prepare` to generate data/processed/."
    );
  }

  const meta = JSON.parse(fs.readFileSync(metaPath, "utf-8")) as CompactMetaFile;
  const gzBuffer = fs.readFileSync(compactPath);
  const csvText = zlib.gunzipSync(gzBuffer).toString("utf-8");

  const result = runDataPipelineFromCsv(csvText, {
    datasetId: DEFAULT_DATASET_ID,
    datasetTitle: meta.structureMeta.structureName,
    sourceFileName: meta.sourceFileName,
    sourceFileSizeBytes: meta.sourceFileSizeBytes,
    isLosslessCompactSource: true,
    declaredNutsVintage: null,
    customMapping: COMPACT_EUROSTAT_MAPPING,
    catalogs: loadNutsCatalogs(),
    dictionaries: meta.dictionaries,
    sourceHeadersOverride: meta.sourceHeaders,
    emptyColumnsOverride: meta.emptyColumnsCount,
    structureIdOverride: meta.structureMeta.structureId,
  });

  if (!result.ok) {
    throw new Error(`Failed to initialize bundled dataset: ${result.error}`);
  }

  store.defaultDataset = result;
  return result;
}

export function ingestUploadedCsv(
  csvText: string,
  fileName: string,
  fileSizeBytes: number,
  customMapping?: DatasetColumnMapping
): PipelineResult {
  const datasetId = `upload-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const result = runDataPipelineFromCsv(csvText, {
    datasetId,
    sourceFileName: fileName,
    sourceFileSizeBytes: fileSizeBytes,
    isLosslessCompactSource: false,
    declaredNutsVintage: null,
    customMapping,
    catalogs: loadNutsCatalogs(),
  });

  if (result.ok) {
    if (store.uploadedDatasets.size >= 5) {
      const oldestKey = store.uploadedDatasets.keys().next().value;
      if (oldestKey) store.uploadedDatasets.delete(oldestKey);
    }
    store.uploadedDatasets.set(datasetId, {
      dataset: result,
      createdAt: Date.now(),
    });
  }

  return result;
}

export function getDatasetById(datasetId?: string): PipelineSuccessResult {
  if (!datasetId || datasetId === DEFAULT_DATASET_ID) {
    return getDefaultDataset();
  }
  const uploaded = store.uploadedDatasets.get(datasetId);
  if (!uploaded) {
    throw new Error(
      `Uploaded dataset "${datasetId}" is no longer in server memory (serverless instances are ephemeral). Re-upload the CSV or switch back to the bundled Eurostat dataset.`
    );
  }
  return uploaded.dataset;
}

/** Explicitly removes an uploaded dataset from ephemeral in-process session memory. */
export function clearUploadedDataset(datasetId: string): boolean {
  return store.uploadedDatasets.delete(datasetId);
}

export function getDatasetOverviewPayload(datasetId?: string) {
  const ds = getDatasetById(datasetId);
  return {
    datasetId: ds.qualityReport.datasetId,
    mapping: ds.mapping,
    qualityReport: ds.qualityReport,
    dimensions: ds.dimensions,
    geographyCatalogs: getCatalogMetadataSummary(),
    issuesSample: ds.issuesSample.slice(0, 50),
    deploymentLimits: {
      maxServerUploadBytes: MAX_UPLOAD_BYTES,
      vercelRequestBodyLimitMb: 4.5,
      note: "Vercel Serverless Functions cap request bodies at 4.5 MB and use ephemeral memory. The full 213.5 MB Eurostat dataset is pre-bundled losslessly at 3.02 MB gzip; custom server uploads are capped at 4.0 MB.",
    },
  };
}
