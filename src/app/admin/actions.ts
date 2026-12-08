"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeRecompute } from "@/lib/vehicles";
import { dbErrorMessage, VEHICLE_TYPES, FUEL_TYPES, TRANSMISSIONS } from "@/lib/validation";
import { notifyUsers, workshopStaff } from "@/lib/notifications/inapp";
import { WORKSHOP_STATUS_LABEL } from "@/lib/labels";

type State = { error?: string; ok?: string } | undefined;
const SYSTEMS = ["engine", "transmission", "brakes", "cooling", "suspension_steering", "electrical", "tires", "other"] as const;
const SOURCES = ["manufacturer_manual", "technical_bulletin", "trusted_technical", "complementary"] as const;
const optInt = (min: number, max: number) => z.union([z.literal(""), z.coerce.number().int().min(min).max(max)]).transform((v) => (v === "" ? null : v));
const optText = (max: number) => z.string().trim().max(max).transform((v) => v || null);

/** Recalcula previsões dos veículos afetados por mudança no catálogo técnico (após checagem de papel). */
async function recomputeWhere(column: "model_id" | "version_id", id: string) {
  const admin = createAdminClient();
  const { data } = await admin.from("vehicles").select("id").eq(column, id).is("archived_at", null).limit(5000);
  const ids = ((data ?? []) as { id: string }[]).map((v) => v.id);
  for (let i = 0; i < ids.length; i += 10) await Promise.all(ids.slice(i, i + 10).map((v) => safeRecompute(v)));
  return ids.length;
}
async function relinkAndRecompute(supabase: Awaited<ReturnType<typeof requireStaff>>["supabase"]) {
  const { data, error } = await supabase.rpc("relink_vehicles_catalog");
  if (error) return { linked: 0, error: error.message };
  const ids = ((data ?? []) as unknown[]).filter((v): v is string => typeof v === "string");
  for (let i = 0; i < ids.length; i += 10) await Promise.all(ids.slice(i, i + 10).map((v) => safeRecompute(v)));
  return { linked: ids.length };
}

// ---------- Oficinas ---------------------------------------------------------
export async function setWorkshopStatus(form: FormData) {
  const ctx = await requireStaff(["admin", "support"]);
  const p = z.object({ id: z.uuid(), status: z.enum(["pending", "approved", "suspended"]) }).safeParse({ id: form.get("id"), status: form.get("status") });
  if (!p.success) return;
  const { error } = await ctx.supabase.from("workshops").update({ status: p.data.status }).eq("id", p.data.id);
  if (!error) {
    await notifyUsers(await workshopStaff(p.data.id), {
      kind: "system", title: `Oficina ${WORKSHOP_STATUS_LABEL[p.data.status].toLowerCase()}`,
      body: p.data.status === "approved" ? "Sua oficina foi aprovada e já aparece na busca do EasyCARe." : `Situação do cadastro: ${WORKSHOP_STATUS_LABEL[p.data.status]}.`,
      link: "/app/oficina",
    });
  }
  revalidatePath("/admin/oficinas");
}

// ---------- Catálogo de manutenção --------------------------------------------
export async function saveCatalogItem(_: State, form: FormData): Promise<State> {
  const ctx = await requireStaff(["admin"]);
  const p = z.object({
    id: z.union([z.literal(""), z.uuid()]),
    code: z.string().trim().regex(/^[a-z0-9_]{2,60}$/, "Código: letras minúsculas, números e _."),
    system: z.enum(SYSTEMS),
    name: z.string().trim().min(2).max(120),
    description: optText(1000),
    conditional_note: optText(300),
    applies_to: z.array(z.enum(VEHICLE_TYPES)),
    is_inspection: z.boolean(),
    is_active: z.boolean(),
    sort_order: z.coerce.number().int().min(0).max(100000),
  }).safeParse({
    id: form.get("id") ?? "", code: form.get("code"), system: form.get("system"), name: form.get("name"),
    description: String(form.get("description") ?? ""), conditional_note: String(form.get("conditional_note") ?? ""),
    applies_to: form.getAll("applies_to").map(String), is_inspection: form.get("is_inspection") === "on",
    is_active: form.get("is_active") === "on", sort_order: form.get("sort_order") || 0,
  });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Dados inválidos." };
  const { id, ...row } = p.data;
  const data = { ...row, applies_to: row.applies_to.length === 0 || row.applies_to.length === VEHICLE_TYPES.length ? null : row.applies_to };
  const { error } = id ? await ctx.supabase.from("maintenance_catalog").update(data).eq("id", id) : await ctx.supabase.from("maintenance_catalog").insert(data);
  if (error) return { error: error.code === "23505" ? "Já existe item com este código." : dbErrorMessage(error.message) };
  revalidatePath("/admin/catalogo");
  return { ok: "Item salvo. As previsões dos veículos são atualizadas no próximo recálculo." };
}

// ---------- Base de veículos (marca / modelo / versão) ------------------------
export async function saveMake(_: State, form: FormData): Promise<State> {
  const ctx = await requireStaff(["admin"]);
  const p = z.object({ name: z.string().trim().min(1).max(60), vehicle_types: z.array(z.enum(VEHICLE_TYPES)) })
    .safeParse({ name: form.get("name"), vehicle_types: form.getAll("vehicle_types").map(String) });
  if (!p.success) return { error: "Informe o nome da marca." };
  const { error } = await ctx.supabase.from("vehicle_makes").insert(p.data);
  if (error) return { error: error.code === "23505" ? "Marca já cadastrada." : dbErrorMessage(error.message) };
  revalidatePath("/admin/veiculos");
  return { ok: "Marca cadastrada." };
}

export async function saveModel(_: State, form: FormData): Promise<State> {
  const ctx = await requireStaff(["admin"]);
  const p = z.object({ make_id: z.uuid("Escolha a marca."), name: z.string().trim().min(1).max(80), vehicle_type: z.enum(VEHICLE_TYPES) })
    .safeParse({ make_id: form.get("make_id"), name: form.get("name"), vehicle_type: form.get("vehicle_type") });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Dados inválidos." };
  const { error } = await ctx.supabase.from("vehicle_models").insert(p.data);
  if (error) return { error: error.code === "23505" ? "Modelo já cadastrado para esta marca." : dbErrorMessage(error.message) };
  const r = await relinkAndRecompute(ctx.supabase);
  revalidatePath("/admin/veiculos");
  return { ok: `Modelo cadastrado. ${r.linked} veículo(s) de usuários vinculado(s) automaticamente.` };
}

export async function saveVersion(_: State, form: FormData): Promise<State> {
  const ctx = await requireStaff(["admin"]);
  const p = z.object({
    model_id: z.uuid("Escolha o modelo."), name: z.string().trim().min(1).max(120),
    year_from: optInt(1900, 2100), year_to: optInt(1900, 2100), engine: optText(60),
    fuel: z.union([z.literal(""), z.enum(FUEL_TYPES)]).transform((v) => v || null),
    transmission: z.union([z.literal(""), z.enum(TRANSMISSIONS)]).transform((v) => v || null),
  }).safeParse({
    model_id: form.get("model_id"), name: form.get("name"), year_from: form.get("year_from") ?? "", year_to: form.get("year_to") ?? "",
    engine: String(form.get("engine") ?? ""), fuel: form.get("fuel") ?? "", transmission: form.get("transmission") ?? "",
  });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Dados inválidos." };
  if (p.data.year_from && p.data.year_to && p.data.year_to < p.data.year_from) return { error: "Ano final menor que o inicial." };
  const { error } = await ctx.supabase.from("vehicle_versions").insert(p.data);
  if (error) return { error: dbErrorMessage(error.message) };
  const r = await relinkAndRecompute(ctx.supabase);
  revalidatePath("/admin/veiculos");
  return { ok: `Versão cadastrada. ${r.linked} veículo(s) vinculado(s).` };
}

export async function relinkVehicles(): Promise<State> {
  const ctx = await requireStaff(["admin"]);
  const r = await relinkAndRecompute(ctx.supabase);
  if (r.error) return { error: dbErrorMessage(r.error) };
  revalidatePath("/admin/veiculos");
  return { ok: `${r.linked} veículo(s) vinculado(s) ou atualizado(s).` };
}

// ---------- Intervalos técnicos (com fonte obrigatória) -----------------------
export async function saveInterval(_: State, form: FormData): Promise<State> {
  const ctx = await requireStaff(["admin"]);
  const p = z.object({
    catalog_id: z.uuid("Escolha o item de manutenção."),
    scope: z.enum(["model", "version"]),
    target: z.uuid("Escolha o modelo ou a versão."),
    km_interval: optInt(1, 2_000_000), months_interval: optInt(1, 240),
    severe_km_interval: optInt(1, 2_000_000), severe_months_interval: optInt(1, 240),
    year_from: optInt(1900, 2100), year_to: optInt(1900, 2100),
    usage_conditions: optText(500), technical_notes: optText(2000),
    source_type: z.enum(SOURCES),
    source_reference: z.string().trim().min(5, "Informe a referência da fonte (documento, edição, página).").max(500),
    confidence: z.enum(["high", "medium", "low"]),
  }).safeParse({
    catalog_id: form.get("catalog_id"), scope: form.get("scope"), target: form.get(form.get("scope") === "version" ? "version_id" : "model_id"),
    km_interval: String(form.get("km_interval") ?? "").replace(/\D/g, ""), months_interval: form.get("months_interval") ?? "",
    severe_km_interval: String(form.get("severe_km_interval") ?? "").replace(/\D/g, ""), severe_months_interval: form.get("severe_months_interval") ?? "",
    year_from: form.get("year_from") ?? "", year_to: form.get("year_to") ?? "",
    usage_conditions: String(form.get("usage_conditions") ?? ""), technical_notes: String(form.get("technical_notes") ?? ""),
    source_type: form.get("source_type"), source_reference: String(form.get("source_reference") ?? ""), confidence: form.get("confidence"),
  });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Dados inválidos." };
  const d = p.data;
  if (d.km_interval == null && d.months_interval == null) return { error: "Informe o intervalo em km, em meses ou ambos." };
  const { scope, target, ...rest } = d;
  const { error } = await ctx.supabase.from("maintenance_intervals").insert({
    ...rest, model_id: scope === "model" ? target : null, version_id: scope === "version" ? target : null, created_by: ctx.user.id,
  });
  if (error) return { error: dbErrorMessage(error.message) };
  const n = await recomputeWhere(scope === "model" ? "model_id" : "version_id", target);
  revalidatePath("/admin/intervalos");
  return { ok: `Intervalo publicado (auditado). Previsões de ${n} veículo(s) recalculadas.` };
}

export async function deactivateInterval(form: FormData) {
  const ctx = await requireStaff(["admin"]);
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return;
  const { data } = await ctx.supabase.from("maintenance_intervals").update({ is_active: false }).eq("id", id.data).is("vehicle_id", null).select("model_id, version_id").maybeSingle();
  if (data?.model_id) await recomputeWhere("model_id", data.model_id);
  if (data?.version_id) await recomputeWhere("version_id", data.version_id);
  revalidatePath("/admin/intervalos");
}
