import { protectedResourceMetadata } from "@/lib/mcp/oauth";

// Anano: RFC 9728 metadata for the MCP endpoint. Claude reads it after /api/mcp answers 401 and
// learns that Supabase Auth issues the tokens. Served at both
// /.well-known/oauth-protected-resource/api/mcp (the path-specific URL) and
// /.well-known/oauth-protected-resource (older clients try the bare one).
export const dynamic = "force-dynamic";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS" };

export function GET(): Response {
  return Response.json(protectedResourceMetadata(), {
    headers: { ...CORS, "Cache-Control": "public, max-age=300" },
  });
}

export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: CORS });
}
