import { apiError, withApiKey } from "@/lib/api/http";
import { decodeCursor, page, parseLimit } from "@/lib/api/cursor";
import { listVehicles, vehicleDto } from "@/lib/api/data";

export async function GET(request: Request) {
  return withApiKey(request, "read", async (ctx) => {
    const sp = new URL(request.url).searchParams;
    const limit = parseLimit(sp.get("limit"));
    if (!limit) return apiError("invalid_request", { limit: "Use um número de 1 a 100." });
    const raw = sp.get("cursor");
    const cursor = raw ? decodeCursor(raw, "id") : null;
    if (raw && !cursor) return apiError("invalid_request", { cursor: "Cursor inválido." });
    const archived = sp.get("archived");
    if (archived !== null && archived !== "true" && archived !== "false") return apiError("invalid_request", { archived: "Use true ou false." });
    const { data, next_cursor } = page(await listVehicles(ctx, { limit, after: cursor?.[0] ?? null, archived: archived === "true" }), limit, (v) => [v.id]);
    return Response.json({ data: data.map(vehicleDto), next_cursor });
  });
}
