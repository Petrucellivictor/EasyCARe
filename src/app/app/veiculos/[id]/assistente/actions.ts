"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getContext } from "@/lib/auth";
import { buildPrompt, diagnose, type DiagnoseResult } from "@/lib/ai/diagnose";
import { safetyAlerts } from "@/lib/ai/safety";
import { AI_CONSENT_VERSION, enforceSafety, type Diagnosis } from "@/lib/ai/schema";
import { integrations } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { dbErrorMessage } from "@/lib/validation";
import { getVehicleOr404 } from "@/lib/vehicles";

type State = { error?: string; ok?: string } | undefined;
export type AskState = { error?: string; answer?: Diagnosis; symptom?: string; notSaved?: boolean } | undefined;

export async function setAiConsent(vehicleId: string, _: State, form: FormData): Promise<State> {
  const granted = form.get("granted") === "1";
  if (granted && form.get("consent") !== "on") return { error: "Marque a autorização para continuar." };
  const ctx = await getContext();
  const { error } = await ctx.supabase.from("consents").insert({ user_id: ctx.user.id, kind: "ai_assistant", version: AI_CONSENT_VERSION, granted });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath(`/app/veiculos/${vehicleId}/assistente`);
  return { ok: granted ? "Autorização registrada." : "Autorização retirada." };
}

export async function askAssistant(vehicleId: string, _: AskState, form: FormData): Promise<AskState> {
  if (!integrations.ai) return { error: "O assistente não está configurado." };
  const p = z.object({ id: z.uuid(), symptom: z.string().trim().min(10, "Descreva o sintoma com um pouco mais de detalhe.").max(1500, "Resuma em até 1.500 caracteres.") })
    .safeParse({ id: vehicleId, symptom: form.get("symptom") ?? "" });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Dados inválidos." };
  const ctx = await getContext();
  const v = await getVehicleOr404(ctx.supabase, p.data.id);
  // O banco confere acesso ao veículo, autorização e limite do dia antes de qualquer envio.
  const { error } = await ctx.supabase.rpc("ai_reserve", { p_vehicle: v.id });
  if (error) return { error: dbErrorMessage(error.message), symptom: p.data.symptom };
  const admin = createAdminClient(); // acesso já conferido por ai_reserve
  let r: DiagnoseResult = { ok: false, error: "Não foi possível obter a resposta. Tente de novo." };
  try {
    const [services, members] = await Promise.all([
      ctx.supabase.from("maintenance_records").select("title, performed_at, km, provider_name").eq("vehicle_id", v.id).is("voided_at", null).order("performed_at", { ascending: false }).limit(8)
        .overrideTypes<{ title: string; performed_at: string; km: number; provider_name: string | null }[], { merge: false }>(),
      // Só para retirar estes nomes do texto; eles não são enviados.
      admin.from("organization_members").select("profiles!organization_members_user_id_fkey(full_name), organizations(name)").eq("org_id", v.org_id)
        .overrideTypes<{ profiles: { full_name: string | null } | null; organizations: { name: string } | null }[], { merge: false }>(),
    ]);
    if (services.error || members.error) throw new Error((services.error ?? members.error)!.message);
    const present = (list: (string | null | undefined)[]) => [...new Set(list.filter((n): n is string => Boolean(n)))];
    r = await diagnose(buildPrompt(v, services.data, p.data.symptom, {
      people: present([ctx.profile?.full_name, ...members.data.map((m) => m.profiles?.full_name)]),
      places: present([...members.data.map((m) => m.organizations?.name), ...services.data.map((s) => s.provider_name)]),
      ids: present([v.hull_registration]),
    }));
  } catch (e) {
    console.error("[easycare] IA: consulta interrompida", e instanceof Error ? e.message : "desconhecida");
  }
  if (!r.ok) {
    // Sem resposta, a consulta não conta no limite do dia.
    const { error: refundError } = await admin.rpc("ai_refund", { p_org: v.org_id, p_user: ctx.user.id });
    if (refundError) console.error("[easycare] IA: cota não devolvida", refundError.message);
    return { error: r.error, symptom: p.data.symptom };
  }
  const alerts = safetyAlerts(p.data.symptom).map((a) => a.key);
  const answer = enforceSafety(r.answer, alerts.length > 0);
  const { error: saveError } = await admin.from("ai_consultations").insert({ org_id: v.org_id, vehicle_id: v.id, user_id: ctx.user.id, symptom: p.data.symptom, alerts, answer, model: r.model });
  if (saveError) console.error("[easycare] IA: resposta não guardada", saveError.code);
  revalidatePath(`/app/veiculos/${v.id}/assistente`);
  return { answer, notSaved: Boolean(saveError) };
}

export async function deleteConsultation(vehicleId: string, _: State, form: FormData): Promise<State> {
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { error: "Dados inválidos." };
  const ctx = await getContext();
  const { data, error } = await ctx.supabase.from("ai_consultations").delete().eq("id", id.data).select("id");
  if (error || !data?.length) return { error: "Você não tem permissão para apagar esta consulta." };
  revalidatePath(`/app/veiculos/${vehicleId}/assistente`);
  return { ok: "Consulta apagada." };
}
