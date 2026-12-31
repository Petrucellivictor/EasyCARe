"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getContext } from "@/lib/auth";
import { accessError } from "@/lib/telemetry/access";
import { dbErrorMessage } from "@/lib/validation";
import { getVehicleOr404 } from "@/lib/vehicles";
import { DEADLINE_KINDS, DEADLINE_KIND_LABEL } from "@/lib/deadlines";
import type { ActionState } from "./actions";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe uma data válida.");
const deadlineSchema = z.object({
  kind: z.enum(DEADLINE_KINDS, { message: "Escolha o tipo de prazo." }),
  title: z.string().trim().max(120, "Use até 120 caracteres.").optional(),
  due_on: isoDate,
  notes: z.string().trim().max(500, "Use até 500 caracteres.").optional(),
  document_id: z.string().uuid().optional().or(z.literal("")),
});

function revalidate(vehicleId: string) {
  revalidatePath(`/app/veiculos/${vehicleId}`);
  revalidatePath("/app");
}

export async function createDeadline(vehicleId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await getContext();
  const vehicle = await getVehicleOr404(ctx.supabase, vehicleId);
  const no = await accessError(ctx.supabase, vehicle.id, "manage", "Seu papel nesta conta não permite cadastrar prazos.");
  if (no) return { error: no };
  const parsed = deadlineSchema.safeParse({
    kind: form.get("kind"), title: form.get("title") ?? undefined, due_on: form.get("due_on"),
    notes: form.get("notes") ?? undefined, document_id: form.get("document_id") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const d = parsed.data;
  const title = d.title || DEADLINE_KIND_LABEL[d.kind];
  if (title.length < 2) return { error: "Dê um nome ao prazo." };
  const { error } = await ctx.supabase.from("vehicle_deadlines").insert({
    vehicle_id: vehicle.id, org_id: vehicle.org_id, kind: d.kind, title, due_on: d.due_on,
    notes: d.notes || null, document_id: d.document_id || null,
  });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidate(vehicle.id);
  return { ok: "Prazo cadastrado. Avisaremos 30, 15, 7 e 1 dia antes e no dia." };
}

export async function completeDeadline(vehicleId: string, deadlineId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await getContext();
  const vehicle = await getVehicleOr404(ctx.supabase, vehicleId);
  const next = String(form.get("next_due") ?? "").trim();
  if (next && !isoDate.safeParse(next).success) return { error: "Informe uma data válida para o próximo vencimento." };
  const { error } = await ctx.supabase.rpc("complete_deadline", { p_deadline: deadlineId, p_next_due: next || null });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidate(vehicle.id);
  return { ok: next ? "Prazo concluído e renovado." : "Prazo concluído." };
}

export async function cancelDeadline(vehicleId: string, deadlineId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await getContext();
  const vehicle = await getVehicleOr404(ctx.supabase, vehicleId);
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < 5) return { error: "Explique o motivo em pelo menos 5 caracteres." };
  const { data, error } = await ctx.supabase.from("vehicle_deadlines")
    .update({ canceled_at: new Date().toISOString(), cancel_reason: reason.slice(0, 300) })
    .eq("id", deadlineId).eq("vehicle_id", vehicle.id).select("id");
  if (error) return { error: dbErrorMessage(error.message) };
  if (!data?.length) return { error: "Prazo não encontrado ou sem permissão." };
  revalidate(vehicle.id);
  return { ok: "Prazo cancelado. Ele continua no histórico com o motivo." };
}

export async function rescheduleDeadline(vehicleId: string, deadlineId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await getContext();
  const vehicle = await getVehicleOr404(ctx.supabase, vehicleId);
  const due = String(form.get("due_on") ?? "");
  if (!isoDate.safeParse(due).success) return { error: "Informe uma data válida." };
  const { data, error } = await ctx.supabase.from("vehicle_deadlines").update({ due_on: due })
    .eq("id", deadlineId).eq("vehicle_id", vehicle.id).select("id");
  if (error) return { error: dbErrorMessage(error.message) };
  if (!data?.length) return { error: "Prazo não encontrado ou sem permissão." };
  revalidate(vehicle.id);
  return { ok: "Data corrigida." };
}
