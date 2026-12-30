import { z } from "zod";
import { apiError, isApiErrorCode, readJson, withApiKey } from "@/lib/api/http";
import { isUuid } from "@/lib/api/cursor";
import { safeRecompute } from "@/lib/vehicles";

const body = z.strictObject({
  odometer_km: z.number("Informe a quilometragem.").int("Use um número inteiro.").min(0).max(5_000_000),
  read_at: z.iso.datetime({ offset: true, error: "Use uma data ISO 8601 com fuso." }).optional(),
});
const result = z.union([
  z.object({ ok: z.literal(true), reading_id: z.number(), km: z.number(), previous_km: z.number(), read_at: z.string() }),
  z.object({ ok: z.literal(false), code: z.string(), current_km: z.number().optional() }),
]);

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withApiKey(request, "write:odometer", async (ctx) => {
    const { id } = await params;
    if (!isUuid(id)) return apiError("not_found");
    const b = await readJson(request, body);
    if ("response" in b) return b.response;
    const { data, error } = await ctx.admin.rpc("api_add_odometer", { p_key: ctx.keyId, p_vehicle: id, p_km: b.data.odometer_km, p_read_at: b.data.read_at ?? null });
    const r = result.safeParse(data);
    if (error || !r.success) return apiError("internal_error");
    if (!r.data.ok) return apiError(isApiErrorCode(r.data.code) ? r.data.code : "internal_error", r.data.current_km != null ? { current_odometer_km: r.data.current_km } : undefined);
    await safeRecompute(id);
    return Response.json({ data: { reading_id: r.data.reading_id, vehicle_id: id, odometer_km: r.data.km, previous_odometer_km: r.data.previous_km, read_at: r.data.read_at } }, { status: 201 });
  });
}
