import { NextRequest, NextResponse } from "next/server";
import { getDatasetById } from "@/lib/data/serverDatasetStore";
import { executeExplorerQuery, ExplorerQuerySchema } from "@/lib/pipeline/filterAndAggregate";

export const runtime = "nodejs";

/**
 * POST /api/dataset/query
 * Validates user-directed analysis filters via Zod and returns coordinated
 * line/bar/breakdown series, visualization suitability rules, summary KPIs,
 * warnings, and paginated canonical records.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = ExplorerQuerySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid query parameters.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const dataset = getDatasetById(parsed.data.datasetId);
    const response = executeExplorerQuery(dataset.observations, parsed.data);
    return NextResponse.json(response, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to execute query.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
