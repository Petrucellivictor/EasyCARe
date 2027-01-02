"use server";
import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/auth";
import { accessError, canCorrectKm, vehicleErrorMessage } from "@/lib/telemetry/access";
import { kmLowerMessage } from "@/lib/validation";
import { numberErrors, parseUsage } from "@/lib/form-numbers";
import { getVehicleOr404, safeRecompute } from "@/lib/vehicles";
import { formatUsage, isWatercraft, usageUnit } from "@/lib/usage";
import { CHECK_RESULT_LABEL, checklistFor, checklistResult, isCheckStatus } from "@/lib/checklist";

export type ChecklistState = { error?: string; ok?: string; savedAt?: number; fieldErrors?: Record<string, string> } | undefined;

export async function createChecklist(vehicleId: string, _: ChecklistState, form: FormData): Promise<ChecklistState> {
  const ctx = await getContext();
  const vehicle = await getVehicleOr404(ctx.supabase, vehicleId);
  const no = await accessError(ctx.supabase, vehicle.id, "log", "Seu papel nesta conta não permite registrar checklists.");
  if (no) return { error: no };
  if (vehicle.archived_at) return { error: "Veículo arquivado." };

  const defs = checklistFor(vehicle.vehicle_type, vehicle.fuel);
  const items = [];
  for (const d of defs) {
    const status = form.get(`status_${d.key}`);
    if (!isCheckStatus(status)) return { error: `Responda o item “${d.label}”.` };
    const note = String(form.get(`note_${d.key}`) ?? "").trim().slice(0, 300);
    if ((status === "fail" || status === "attention") && note.length < 3) return { error: `Descreva o que encontrou em “${d.label}”.` };
    items.push({ key: d.key, label: d.label, status, ...(note ? { note } : {}) });
  }
  const result = checklistResult(items.map((i) => i.status));
  if (!result) return { error: "Marque pelo menos um item como verificado." };

  const typed = parseUsage(form.get("km"), usageUnit(vehicle.vehicle_type));
  const bad = numberErrors({ km: typed });
  if (bad) return bad;
  const km = typed.value;
  if (km != null && km < vehicle.current_km) {
    return { error: `${kmLowerMessage(await canCorrectKm(ctx.supabase, vehicle.id), vehicle.vehicle_type)} Último registro: ${formatUsage(vehicle.current_km, vehicle.vehicle_type)}.` };
  }
  const notes = String(form.get("notes") ?? "").trim().slice(0, 1000);

  const { error } = await ctx.supabase.from("vehicle_checklists").insert({
    vehicle_id: vehicle.id, org_id: vehicle.org_id, km, items, notes: notes || null,
  });
  if (error) return { error: await vehicleErrorMessage(ctx.supabase, vehicle.id, error.message, vehicle.vehicle_type) };
  if (km != null && km > vehicle.current_km) await safeRecompute(vehicle.id);
  revalidatePath(`/app/veiculos/${vehicle.id}/checklist`);
  revalidatePath(`/app/veiculos/${vehicle.id}`);
  return {
    ok: result === "ok" ? isWatercraft(vehicle.vehicle_type) ? "Checklist salvo. Boa navegação!" : "Checklist salvo. Boa viagem!"
      : result === "attention" ? `Checklist salvo: ${CHECK_RESULT_LABEL.attention.toLowerCase()}. Os gestores da conta foram avisados.`
      : "Checklist salvo com problema. Os gestores da conta foram avisados. Resolva antes de sair.",
    savedAt: Date.now(),
  };
}
