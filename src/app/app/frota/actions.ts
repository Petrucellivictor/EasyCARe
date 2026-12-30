"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canManage, getContext } from "@/lib/auth";
import { API_SCOPES, newApiKey } from "@/lib/api/keys";
import { LICENSE_CATEGORIES } from "@/lib/fleet/license";
import { dbErrorMessage } from "@/lib/validation";

type State = { error?: string; ok?: string } | undefined;
const date = z.iso.date("Escolha uma data válida.");

// O banco repete a checagem de papel e de plano em cada função.
async function manager() {
  const ctx = await getContext();
  return canManage(ctx.role) ? ctx : null;
}
const DENIED: State = { error: "Você não tem permissão para esta ação." };

export async function assignDriver(_: State, form: FormData): Promise<State> {
  const ctx = await manager();
  if (!ctx) return DENIED;
  const p = z.object({ vehicle: z.uuid("Escolha o veículo."), user: z.uuid("Escolha a pessoa."), starts_on: date, primary: z.boolean(), replace: z.boolean() }).safeParse({
    vehicle: form.get("vehicle"), user: form.get("user"), starts_on: form.get("starts_on"), primary: form.get("kind") !== "extra", replace: form.get("replace") === "on",
  });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Dados inválidos." };
  const { error } = await ctx.supabase.rpc("assign_vehicle_driver", { p_vehicle: p.data.vehicle, p_user: p.data.user, p_primary: p.data.primary, p_starts_on: p.data.starts_on, p_replace: p.data.replace });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath("/app/frota", "layout");
  return { ok: "Motorista definido." };
}

export async function endDriver(_: State, form: FormData): Promise<State> {
  const ctx = await manager();
  if (!ctx) return DENIED;
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { error: "Dados inválidos." };
  const { error } = await ctx.supabase.rpc("end_vehicle_driver", { p_id: id.data });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath("/app/frota", "layout");
  return { ok: "Período encerrado." };
}

export async function saveLicense(_: State, form: FormData): Promise<State> {
  const ctx = await manager();
  if (!ctx) return DENIED;
  const p = z.object({ user: z.uuid(), category: z.enum(LICENSE_CATEGORIES, "Escolha a categoria."), expires_on: date })
    .safeParse({ user: form.get("user"), category: form.get("category"), expires_on: form.get("expires_on") });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Dados inválidos." };
  const { error } = await ctx.supabase.rpc("set_driver_license", { p_org: ctx.org.id, p_user: p.data.user, p_category: p.data.category, p_expires_on: p.data.expires_on });
  if (error) return { error: error.message.includes("check constraint") ? "Confira a data de validade." : dbErrorMessage(error.message) };
  revalidatePath("/app/frota/motoristas");
  return { ok: "CNH salva." };
}

export async function setOnlyAssigned(_: State, form: FormData): Promise<State> {
  const ctx = await manager();
  if (!ctx) return DENIED;
  const on = form.get("on") === "1";
  const { error } = await ctx.supabase.rpc("set_drivers_only_assigned", { p_org: ctx.org.id, p_on: on });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath("/app/frota/motoristas");
  return { ok: on ? "Regra ligada." : "Regra desligada." };
}

export type SecretState = { error?: string; secret?: string; name?: string } | undefined;

/** O segredo aparece uma vez, na resposta desta ação. No banco fica só o SHA-256. */
export async function createKey(_: SecretState, form: FormData): Promise<SecretState> {
  const ctx = await getContext();
  const p = z.object({
    name: z.string().trim().min(2, "Dê um nome para a chave.").max(60), days: z.coerce.number().int().min(1).max(730),
    scopes: z.array(z.enum(API_SCOPES)).min(1, "Escolha pelo menos uma permissão."),
  }).safeParse({ name: form.get("name") ?? "", days: form.get("days"), scopes: form.getAll("scopes").map(String) });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Dados inválidos." };
  const k = newApiKey();
  const { error } = await ctx.supabase.rpc("create_api_key", { p_org: ctx.org.id, p_name: p.data.name, p_scopes: p.data.scopes, p_days: p.data.days, p_prefix: k.prefix, p_hash: k.hash });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath("/app/frota/integracoes");
  return { secret: k.secret, name: p.data.name };
}

export async function revokeKey(_: State, form: FormData): Promise<State> {
  const ctx = await getContext();
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { error: "Dados inválidos." };
  const { error } = await ctx.supabase.rpc("revoke_api_key", { p_id: id.data });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath("/app/frota/integracoes");
  return { ok: "Chave revogada." };
}
