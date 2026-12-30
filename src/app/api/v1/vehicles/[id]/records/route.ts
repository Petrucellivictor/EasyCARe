import { apiError, withApiKey } from "@/lib/api/http";
import { decodeCursor, page, parseLimit } from "@/lib/api/cursor";
import { findVehicle, listRecords } from "@/lib/api/data";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withApiKey(request, "read", async (ctx) => {
    const sp = new URL(request.url).searchParams;
    const limit = parseLimit(sp.get("limit"));
    if (!limit) return apiError("invalid_request", { limit: "Use um número de 1 a 100." });
    const raw = sp.get("cursor");
    const after = raw ? decodeCursor(raw, "date_id") : null;
    if (raw && !after) return apiError("invalid_request", { cursor: "Cursor inválido." });
    const v = await findVehicle(ctx, (await params).id);
    if (!v) return apiError("not_found");
    return Response.json(page(await listRecords(ctx, v.id, { limit, after }), limit, (r) => [r.performed_at, r.id]));
  });
}
