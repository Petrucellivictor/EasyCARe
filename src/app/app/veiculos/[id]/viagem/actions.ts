"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getContext } from "@/lib/auth";
import { newTelemetryToken } from "@/lib/api/keys";
import { DEVICE_KINDS, LOCATION_CONSENT_VERSION, telemetryError } from "@/lib/telemetry/shared";
import { dbErrorMessage } from "@/lib/validation";
import { safeRecompute } from "@/lib/vehicles";

type State = { error?: string; ok?: string } | undefined;
export type DeviceState = { error?: string; secret?: string; name?: string } | undefined;
const path = (id: string) => `/app/veiculos/${id}/viagem`;

// Permissões, consentimento e limites são checados nas funções do banco, com a sessão da pessoa.
export async function enablePhone(vehicleId: string, _: State, form: FormData): Promise<State> {
  if (!z.uuid().safeParse(vehicleId).success) return { error: "Veículo inválido." };
  if (form.get("consent") !== "on") return { error: "Marque a autorização para continuar." };
  const ctx = await getContext();
  const { error } = await ctx.supabase.rpc("enable_phone_gps", { p_vehicle: vehicleId, p_consent_version: LOCATION_CONSENT_VERSION });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath(path(vehicleId));
  return { ok: "Autorização registrada." };
}

export async function createDevice(vehicleId: string, _: DeviceState, form: FormData): Promise<DeviceState> {
  const p = z.object({ vehicle: z.uuid(), kind: z.enum(DEVICE_KINDS, "Escolha o tipo."), name: z.string().trim().min(2, "Dê um nome para o aparelho.").max(60), consent: z.literal("on", "Marque a autorização para continuar.") })
    .safeParse({ vehicle: vehicleId, kind: form.get("kind"), name: form.get("name") ?? "", consent: form.get("consent") });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Dados inválidos." };
  const ctx = await getContext();
  const t = newTelemetryToken();
  const { error } = await ctx.supabase.rpc("create_telemetry_source", { p_vehicle: vehicleId, p_kind: p.data.kind, p_name: p.data.name, p_prefix: t.prefix, p_hash: t.hash, p_consent_version: LOCATION_CONSENT_VERSION });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath(path(vehicleId));
  return { secret: t.secret, name: p.data.name };
}

export async function setSource(vehicleId: string, _: State, form: FormData): Promise<State> {
  const p = z.object({ id: z.uuid(), on: z.enum(["0", "1"]) }).safeParse({ id: form.get("id"), on: form.get("on") });
  if (!p.success) return { error: "Dados inválidos." };
  const on = p.data.on === "1";
  if (on && form.get("consent") !== "on") return { error: "Marque a autorização para ligar de novo." };
  const ctx = await getContext();
  const { error } = await ctx.supabase.rpc("set_telemetry_source", { p_id: p.data.id, p_enabled: on, p_consent_version: on ? LOCATION_CONSENT_VERSION : null });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath(path(vehicleId));
  return { ok: on ? "Ligada." : "Desligada." };
}

const tripSchema = z.strictObject({ key: z.uuid(), km: z.number().positive().max(2000), startedAt: z.number().int().positive(), endedAt: z.number().int().positive() });
const tripResult = z.object({ ok: z.boolean(), code: z.string().nullish(), added_km: z.number().optional(), km: z.number().optional(), recorded: z.boolean().optional() });
/** `final` = não adianta tentar de novo com os mesmos dados. */
export type TripResponse = { ok: true; addedKm: number; km: number } | { ok: false; error: string; final: boolean };

/** Recebe só a distância e os horários. O formato estrito recusa qualquer outro campo, como posição. */
export async function saveTrip(vehicleId: string, trip: unknown): Promise<TripResponse> {
  const p = tripSchema.safeParse(trip);
  if (!p.success || !z.uuid().safeParse(vehicleId).success) return { ok: false, error: "Dados da viagem inválidos.", final: true };
  const ctx = await getContext();
  const { data, error } = await ctx.supabase.rpc("record_phone_trip", {
    p_vehicle: vehicleId, p_idem: p.data.key, p_distance: p.data.km, p_started: new Date(p.data.startedAt).toISOString(), p_ended: new Date(p.data.endedAt).toISOString(),
  });
  if (error) return { ok: false, error: dbErrorMessage(error.message), final: false };
  const r = tripResult.safeParse(data);
  if (!r.success) return { ok: false, error: "Não foi possível registrar.", final: false };
  if (!r.data.ok) return { ok: false, error: telemetryError(r.data.code), final: r.data.code !== "rate_limited" };
  if (r.data.recorded) await safeRecompute(vehicleId); // o banco já confirmou que a pessoa pode registrar neste veículo
  revalidatePath(`/app/veiculos/${vehicleId}`, "layout");
  return { ok: true, addedKm: r.data.added_km ?? 0, km: r.data.km ?? 0 };
}
