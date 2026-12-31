"use server";
import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/auth";
import { accessError } from "@/lib/telemetry/access";
import { dbErrorMessage } from "@/lib/validation";
import { getVehicleOr404, safeRecompute } from "@/lib/vehicles";
import { isFillFuel } from "@/lib/fuel";
import { parseMoneyToCents, todayIso } from "@/lib/format";
import type { ActionState } from "./actions";

function parseDecimal(v: FormDataEntryValue | null): number {
  const s = String(v ?? "").trim().replace(/\s/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  const n = Number.parseFloat(s);
  return Number.isFinite(n) ? n : Number.NaN;
}

export async function createFuelLog(vehicleId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await getContext();
  const vehicle = await getVehicleOr404(ctx.supabase, vehicleId);
  const no = await accessError(ctx.supabase, vehicle.id, "log", "Seu papel nesta conta não permite lançar abastecimentos.");
  if (no) return { error: no };
  const filledAt = String(form.get("filled_at") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(filledAt)) return { error: "Informe a data do abastecimento." };
  if (filledAt > todayIso()) return { error: "A data não pode estar no futuro." };
  const km = Number(String(form.get("km") ?? "").replace(/\D/g, ""));
  if (!Number.isInteger(km) || km <= 0) return { error: "Informe a quilometragem do painel." };
  const fuel = form.get("fuel");
  if (!isFillFuel(fuel)) return { error: "Escolha o combustível." };
  const quantity = parseDecimal(form.get("quantity"));
  if (!(quantity > 0 && quantity <= 2000)) return { error: "Informe a quantidade abastecida." };
  const total = parseMoneyToCents(String(form.get("total") ?? ""));
  if (total <= 0) return { error: "Informe o valor pago." };
  const station = String(form.get("station") ?? "").trim().slice(0, 120) || null;
  const notes = String(form.get("notes") ?? "").trim().slice(0, 500) || null;
  const { error } = await ctx.supabase.from("fuel_logs").insert({
    vehicle_id: vehicle.id, org_id: vehicle.org_id, filled_at: filledAt, km, fuel,
    quantity: Math.round(quantity * 1000) / 1000, total_cents: total, full_tank: form.get("full_tank") === "on", station, notes,
  });
  if (error) return { error: dbErrorMessage(error.message) };
  if (km > (vehicle.current_km ?? 0)) await safeRecompute(vehicle.id);
  revalidatePath(`/app/veiculos/${vehicle.id}`);
  revalidatePath("/app");
  return { ok: "Abastecimento registrado." };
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
  return { ok: "Abastecimento anulado. Ele continua visível no histórico." };
}
