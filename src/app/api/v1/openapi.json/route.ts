import { env } from "@/lib/env";
import { openApiDocument } from "@/lib/api/openapi";

/** Descrição pública da API: não contém dados de contas. */
export function GET() {
  return Response.json(openApiDocument(env.appUrl), { headers: { "Cache-Control": "public, max-age=3600", "Access-Control-Allow-Origin": "*" } });
}
