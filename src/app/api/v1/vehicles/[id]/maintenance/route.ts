import { apiError, withApiKey } from "@/lib/api/http";
import { findVehicle, listForecasts } from "@/lib/api/data";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withApiKey(request, "read", async (ctx) => {
    const v = await findVehicle(ctx, (await params).id);
    if (!v) return apiError("not_found");
    return Response.json({ data: await listForecasts(ctx, v.id) });
  });
}
