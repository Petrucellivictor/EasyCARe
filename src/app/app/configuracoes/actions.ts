"use server";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getContext } from "@/lib/auth";
import { dbErrorMessage } from "@/lib/validation";
import { numberErrors, parseWhole } from "@/lib/form-numbers";
import { CLAIM_COOKIE_KEY } from "@/lib/walk-in";

type State = { error?: string; ok?: string; fieldErrors?: Record<string, string> } | undefined;

export async function saveProfile(_: State, form: FormData): Promise<State> {
  const ctx = await getContext();
  const parsed = z.object({ full_name: z.string().trim().min(2).max(120), phone: z.string().trim().max(30).optional() })
    .safeParse({ full_name: form.get("full_name"), phone: form.get("phone") ?? undefined });
  if (!parsed.success) return { error: "Verifique o nome informado." };
  const { error } = await ctx.supabase.from("profiles").update({ full_name: parsed.data.full_name, phone: parsed.data.phone || null }).eq("id", ctx.user.id);
  if (error) return { error: "Não foi possível salvar." };
  revalidatePath("/app", "layout");
  return { ok: "Perfil atualizado." };
}

/** "10.000, 500": número inválido é erro, nunca descartado nem lido como outro valor. */
function intList(v: FormDataEntryValue | null, max: number, invalid: string): { list: number[]; error?: string } {
  const read = String(v ?? "").split(/[,;\s]+/).filter(Boolean).map((x) => parseWhole(x, { max, invalid }));
  const list = [...new Set(read.flatMap((n) => (n.value === null ? [] : [n.value])))].sort((a, b) => b - a).slice(0, 10);
  return { list, error: read.find((n) => n.error)?.error };
}

export async function saveNotificationPrefs(_: State, form: FormData): Promise<State> {
  const ctx = await getContext();
  const days = intList(form.get("days_before"), 365, "Use dias inteiros de 0 a 365, separados por vírgula.");
  const km = intList(form.get("km_before"), 100_000, "Use km inteiros até 100.000, separados por vírgula.");
  const repeat = parseWhole(form.get("overdue_repeat_days"), { max: 90, invalid: "Informe de 1 a 90 dias." });
  const bad = numberErrors({ days_before: { value: null, error: days.error }, km_before: { value: null, error: km.error }, overdue_repeat_days: repeat });
  if (bad) return bad;
  if (!days.list.length) return { error: "Informe ao menos uma antecedência em dias." };
  if (!repeat.value) return { error: "Repetição após vencimento deve ser entre 1 e 90 dias." };
  const { error } = await ctx.supabase.from("notification_preferences").update({
    email: form.get("email") === "on", push: form.get("push") === "on", days_before: days.list, km_before: km.list, overdue_repeat_days: repeat.value,
  }).eq("user_id", ctx.user.id);
  if (error) return { error: "Não foi possível salvar." };
  revalidatePath("/app/configuracoes");
  return { ok: "Preferências salvas." };
}

export async function requestDataSubject(_: State, form: FormData): Promise<State> {
  const ctx = await getContext();
  const kind = z.enum(["access", "correction", "portability", "deletion"]).safeParse(form.get("kind"));
  if (!kind.success) return { error: "Selecione o tipo de solicitação." };
  // O navegador envia cada quebra de linha como dois caracteres.
  const details = z.string().trim().max(2000).safeParse(String(form.get("details") ?? "").replace(/\r\n/g, "\n"));
  if (!details.success) return { error: dbErrorMessage("DSR_DETAILS_TOO_LONG") };
  const { error } = await ctx.supabase.from("data_subject_requests").insert({ user_id: ctx.user.id, kind: kind.data, details: details.data || null });
  if (error) return { error: error.message.includes("DSR_") ? dbErrorMessage(error.message) : "Não foi possível registrar a solicitação." };
  revalidatePath("/app/configuracoes");
  return { ok: "Solicitação registrada. A resposta aparece aqui em Configurações, no prazo legal." };
}

export async function signOutOthers(): Promise<State> {
  const { supabase } = await getContext();
  const { error } = await supabase.auth.signOut({ scope: "others" });
  if (error) return { error: "Não foi possível encerrar as demais sessões. Tente de novo." };
  return { ok: "As demais sessões foram encerradas." };
}

export async function signOutEverywhere(): Promise<State> {
  const { supabase } = await getContext();
  const { error } = await supabase.auth.signOut({ scope: "global" });
  if (error) return { error: "Não foi possível sair de todos os dispositivos. Tente de novo." };
  (await cookies()).delete(CLAIM_COOKIE_KEY);
  redirect("/entrar");
}
