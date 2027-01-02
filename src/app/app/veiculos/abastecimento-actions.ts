"use server";
import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/auth";
import { accessError, vehicleErrorMessage } from "@/lib/telemetry/access";
import { dbErrorMessage } from "@/lib/validation";
import { getVehicleOr404, safeRecompute } from "@/lib/vehicles";
import { isFillFuel } from "@/lib/fuel";
import { todayIso } from "@/lib/format";
import { numberErrors, parseUsage, parseMoney, parseQuantity } from "@/lib/form-numbers";
import { usageCopy, usageUnit } from "@/lib/usage";
import { voidedKm } from "@/lib/voided-km";
import type { ActionState } from "./actions";

export async function createFuelLog(vehicleId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await getContext();
  const vehicle = await getVehicleOr404(ctx.supabase, vehicleId);
  const no = await accessError(ctx.supabase, vehicle.id, "log", "Seu papel nesta conta não permite lançar abastecimentos.");
  if (no) return { error: no };
  const filledAt = String(form.get("filled_at") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(filledAt)) return { error: "Informe a data do abastecimento." };
  if (filledAt > todayIso()) return { error: "A data não pode estar no futuro." };
  const fuel = form.get("fuel");
  if (!isFillFuel(fuel)) return { error: "Escolha o combustível." };
  const km = parseUsage(form.get("km"), usageUnit(vehicle.vehicle_type), { min: 1, required: usageCopy(vehicle.vehicle_type).required });
  const quantity = parseQuantity(form.get("quantity"), { max: 2000, decimals: 3, required: "Informe a quantidade abastecida." });
  const paid = parseMoney(form.get("total"), { required: "Informe o valor pago.", maxCents: 100_000_000 });
  const total = paid.value === 0 ? { value: null, error: "O valor pago precisa ser maior que zero." } : paid;
  const bad = numberErrors({ km, quantity, total });
  if (bad) return bad;
  const station = String(form.get("station") ?? "").trim().slice(0, 120) || null;
  const notes = String(form.get("notes") ?? "").trim().slice(0, 500) || null;
  const { error } = await ctx.supabase.from("fuel_logs").insert({
    vehicle_id: vehicle.id, org_id: vehicle.org_id, filled_at: filledAt, km: km.value, fuel,
    quantity: quantity.value, total_cents: total.value, full_tank: form.get("full_tank") === "on", station, notes,
  });
  if (error) return { error: await vehicleErrorMessage(ctx.supabase, vehicle.id, error.message, vehicle.vehicle_type) };
  if ((km.value ?? 0) > (vehicle.current_km ?? 0)) await safeRecompute(vehicle.id);
  revalidatePath(`/app/veiculos/${vehicle.id}`);
  revalidatePath("/app");
  return { ok: fuel === "electric" ? "Recarga registrada." : "Abastecimento registrado." };
}

export async function voidFuelLog(vehicleId: string, logId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await getContext();
  const vehicle = await getVehicleOr404(ctx.supabase, vehicleId);
  const no = await accessError(ctx.supabase, vehicle.id, "manage", "Só quem gerencia a conta pode anular abastecimentos.");
  if (no) return { error: no };
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < 5) return { error: "Explique o motivo em pelo menos 5 caracteres." };
  const { data, error } = await ctx.supabase.from("fuel_logs").update({ voided_at: new Date().toISOString(), void_reason: reason.slice(0, 300) })
    .eq("id", logId).eq("vehicle_id", vehicle.id).is("voided_at", null).select("id");
  if (error) return { error: dbErrorMessage(error.message) };
  if (!data?.length) return { error: "Abastecimento não encontrado ou já anulado." };
  revalidatePath(`/app/veiculos/${vehicle.id}`);
  revalidatePath("/app");
  return { ok: "Abastecimento anulado. Ele continua visível no histórico.", ...(await voidedKm(ctx.supabase, logId)) };
}
