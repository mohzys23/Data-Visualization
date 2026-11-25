import { NextRequest, NextResponse } from "next/server";
import {
  clearUploadedDataset,
  getDatasetOverviewPayload,
  ingestUploadedCsv,
  MAX_UPLOAD_BYTES,
} from "@/lib/data/serverDatasetStore";
import { DatasetColumnMappingSchema } from "@/lib/pipeline/mapping";
import type { DatasetColumnMapping } from "@/lib/types/data";

export const runtime = "nodejs";

/**
 * POST /api/dataset/upload
 * Accepts a CSV file (<= 4.0 MB, safely below Vercel's 4.5 MB request body limit)
 * plus an optional JSON `mapping` field so users can upload either Eurostat SDMX-CSV 2.0
 * files (auto-detected) OR custom CSV files with user-defined column role mappings.
 */
export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const mappingRaw = formData.get("mapping");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "No CSV file provided under form field 'file'." },
        { status: 400 }
      );
    }

    if (!file.name.toLowerCase().endsWith(".csv")) {
      return NextResponse.json(
        { error: `Unsupported file "${file.name}". Please upload a .csv file.` },
        { status: 400 }
      );
    }

    if (file.size === 0) {
      return NextResponse.json({ error: "Uploaded CSV file is empty." }, { status: 400 });
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        {
          error: `File "${file.name}" is ${(file.size / (1024 * 1024)).toFixed(2)} MB, exceeding the 4.0 MB server upload limit (Vercel caps serverless request bodies at 4.5 MB).`,
        },
        { status: 413 }
      );
    }

    let customMapping: DatasetColumnMapping | undefined;
    if (typeof mappingRaw === "string" && mappingRaw.trim().length > 0) {
      const parsedJson = JSON.parse(mappingRaw);
      const validated = DatasetColumnMappingSchema.safeParse(parsedJson);
      if (!validated.success) {
        return NextResponse.json(
          { error: "Invalid custom column mapping.", details: validated.error.flatten() },
          { status: 400 }
        );
      }
      customMapping = validated.data;
    }

    const csvText = await file.text();
    const result = ingestUploadedCsv(csvText, file.name, file.size, customMapping);

    if (!result.ok) {
      return NextResponse.json(
        {
          error: result.error,
          missingRequiredColumns: result.missingRequiredColumns,
          notes: result.notes,
        },
        { status: 422 }
      );
    }

    const overview = getDatasetOverviewPayload(result.qualityReport.datasetId);
    return NextResponse.json(overview, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to process uploaded CSV.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * DELETE /api/dataset/upload?datasetId=...
 * Immediately evicts an uploaded dataset from volatile in-process memory.
 */
export async function DELETE(request: NextRequest) {
  const datasetId = request.nextUrl.searchParams.get("datasetId");
  if (!datasetId) {
    return NextResponse.json({ error: "Missing datasetId query parameter." }, { status: 400 });
  }
  const removed = clearUploadedDataset(datasetId);
  return NextResponse.json({ cleared: removed, datasetId }, { status: 200 });
}
