import { NextRequest, NextResponse } from "next/server";
import { getDatasetOverviewPayload } from "@/lib/data/serverDatasetStore";

export const runtime = "nodejs";

/**
 * GET /api/dataset/overview?datasetId=...
 * Returns pre-cleaning/post-cleaning DataQualityReport, dynamic DimensionCatalog,
 * column mapping metadata, and GISCO NUTS 2024 + 2021 catalog provenance.
 */
export async function GET(request: NextRequest) {
  try {
    const datasetId = request.nextUrl.searchParams.get("datasetId") ?? undefined;
    const payload = getDatasetOverviewPayload(datasetId);
    return NextResponse.json(payload, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load dataset overview.";
    return NextResponse.json({ error: message }, { status: 404 });
  }
}
