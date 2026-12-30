import { apiError, withApiKey } from "@/lib/api/http";
import { findVehicle, vehicleDto } from "@/lib/api/data";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withApiKey(request, "read", async (ctx) => {
    const v = await findVehicle(ctx, (await params).id);
    return v ? Response.json({ data: vehicleDto(v) }) : apiError("not_found");
  });
}
