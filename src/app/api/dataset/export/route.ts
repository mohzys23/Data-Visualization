import { NextRequest, NextResponse } from "next/server";
import { getDatasetById } from "@/lib/data/serverDatasetStore";
import { exportObservationsToCsv } from "@/lib/pipeline/csvParser";
import { ExplorerQuerySchema, filterObservations } from "@/lib/pipeline/filterAndAggregate";

export const runtime = "nodejs";

const MAX_EXPORT_ROWS = 50_000;

/**
 * POST /api/dataset/export
 * Exports cleaned & filtered canonical observations as an RFC 4180 CSV download.
 * Missing/confidential values remain empty strings, never converted to 0.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = ExplorerQuerySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid export query parameters.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const dataset = getDatasetById(parsed.data.datasetId);
    const filtered = filterObservations(dataset.observations, parsed.data);

    if (filtered.length > MAX_EXPORT_ROWS) {
      return NextResponse.json(
        {
          error: `Selection contains ${filtered.length.toLocaleString("en-US")} rows, exceeding the ${MAX_EXPORT_ROWS.toLocaleString("en-US")}-row serverless export limit. Narrow your country, region, or year filters before exporting.`,
        },
        { status: 413 }
      );
    }

    const csv = exportObservationsToCsv(filtered);
    const fileName = `eu-tourism-filtered-${parsed.data.unit.toLowerCase()}-nuts${parsed.data.nutsLevel}.csv`;

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "X-Exported-Row-Count": String(filtered.length),
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to export CSV.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
