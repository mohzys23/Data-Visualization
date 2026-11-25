import { NextResponse } from "next/server";
import { loadNutsCatalogs } from "@/lib/geography/nutsCatalog";

export const runtime = "nodejs";

/**
 * GET /api/geography/catalogs
 * Serves bundled official Eurostat GISCO NUTS 2024 & 2021 JSON catalogs to the browser
 * so client-side CSV streaming can validate geography codes locally with zero server upload.
 */
export async function GET() {
  const catalogs = loadNutsCatalogs();
  return NextResponse.json(
    {
      primary2024: catalogs.primary2024,
      fallback2021: catalogs.fallback2021,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
      },
    }
  );
}
