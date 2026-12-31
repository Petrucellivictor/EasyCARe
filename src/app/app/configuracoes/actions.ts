"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getContext } from "@/lib/auth";
import { dbErrorMessage } from "@/lib/validation";
import { signOut } from "@/app/(auth)/actions";

type State = { error?: string; ok?: string } | undefined;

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

const intList = (v: FormDataEntryValue | null, max: number) =>
  [...new Set(String(v ?? "").split(/[,;\s]+/).filter(Boolean).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= max))].sort((a, b) => b - a).slice(0, 10);

export async function saveNotificationPrefs(_: State, form: FormData): Promise<State> {
  const ctx = await getContext();
  const days = intList(form.get("days_before"), 365);
  const km = intList(form.get("km_before"), 100_000);
  const repeat = Number(form.get("overdue_repeat_days") ?? 7);
  if (!days.length) return { error: "Informe ao menos uma antecedência em dias." };
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > 90) return { error: "Repetição após vencimento deve ser entre 1 e 90 dias." };
  const { error } = await ctx.supabase.from("notification_preferences").update({
    email: form.get("email") === "on", push: form.get("push") === "on", days_before: days, km_before: km, overdue_repeat_days: repeat,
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
  return { ok: "Solicitação registrada. Responderemos pelo seu e-mail no prazo legal." };
}

export async function signOutOthers(): Promise<State> {
  await signOut("others");
  return { ok: "As demais sessões foram encerradas." };
}

export async function signOutEverywhere(): Promise<State> {
  await signOut("global");
  return undefined;
}
