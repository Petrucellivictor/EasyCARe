import { z } from "zod";
import { apiError, bearer, isApiErrorCode, readJson } from "@/lib/api/http";
import { KEY_FORMAT } from "@/lib/api/keys";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashToken } from "@/lib/tokens";
import { safeRecompute } from "@/lib/vehicles";

const when = z.iso.datetime({ offset: true, error: "Use uma data ISO 8601 com fuso." });
const body = z.strictObject({
  odometer_km: z.number().min(0).max(5_000_000).optional(),
  distance_km: z.number().positive().max(2_000).optional(),
  started_at: when.optional(),
  ended_at: when.optional(),
}).refine((b) => (b.odometer_km === undefined) !== (b.distance_km === undefined), { message: "Envie odometer_km ou distance_km, um dos dois." });
const result = z.object({
  ok: z.boolean(), code: z.string().nullish(), replayed: z.boolean().optional(), vehicle_id: z.string().optional(),
  added_km: z.number().optional(), km: z.number().optional(), recorded: z.boolean().optional(),
});

/** Recebe quilometragem de rastreadores e leitores OBD-II. Cada aparelho tem um token próprio, ligado a um só veículo. */
export async function POST(request: Request) {
  try {
    const token = bearer(request);
    if (!KEY_FORMAT.telemetry.test(token)) return apiError("invalid_token");
    const key = request.headers.get("idempotency-key") ?? "";
    if (!/^[\x21-\x7e]{8,100}$/.test(key)) return apiError("invalid_request", { "Idempotency-Key": "Cabeçalho obrigatório, de 8 a 100 caracteres." });
    const b = await readJson(request, body);
    if ("response" in b) return b.response;
    const { data, error } = await createAdminClient().rpc("ingest_telemetry", {
      p_hash: hashToken(token), p_idem: key, p_odometer: b.data.odometer_km ?? null, p_distance: b.data.distance_km ?? null,
      p_started: b.data.started_at ?? null, p_ended: b.data.ended_at ?? null,
    });
    const r = result.safeParse(data);
    if (error || !r.success) return apiError("internal_error");
    const replay: Record<string, string> = r.data.replayed ? { "Idempotent-Replayed": "true" } : {};
    if (!r.data.ok) return apiError(isApiErrorCode(r.data.code) ? r.data.code : "internal_error", r.data.km != null ? { current_odometer_km: r.data.km } : undefined, replay);
    if (r.data.recorded && r.data.vehicle_id) await safeRecompute(r.data.vehicle_id);
    return Response.json({ data: { added_km: r.data.added_km, odometer_km: r.data.km, replayed: r.data.replayed ?? false } }, { status: r.data.replayed ? 200 : 201, headers: { "Cache-Control": "no-store", ...replay } });
  } catch (e) {
    console.error("[easycare] telemetria", e instanceof Error ? e.message : e);
    return apiError("internal_error");
  }
}
