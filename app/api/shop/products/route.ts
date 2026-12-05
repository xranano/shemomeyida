import { NextResponse } from "next/server";
import { FIXTURE_PRODUCTS } from "@/lib/fixtures";

// Nino (N1): read from the database. Fixture products until then (S3).
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("query")?.toLowerCase() ?? "";
  const products = FIXTURE_PRODUCTS.filter(
    (p) => !query || p.name.toLowerCase().includes(query) || p.model.toLowerCase().includes(query),
  );
  return NextResponse.json(products);
}
