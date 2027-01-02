"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { numberErrors, parseKm } from "@/lib/form-numbers";
import { requireStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { integrations } from "@/lib/env";
import { checkRefund, sendRefund, type RefundState } from "@/lib/payments/refunds";
import { changePlanStoppingBilling } from "@/lib/payments/change-plan";
import { safeRecompute } from "@/lib/vehicles";
import { dbErrorMessage, optionalInt, VEHICLE_TYPES, FUEL_TYPES, TRANSMISSIONS } from "@/lib/validation";
import { notifyUsers } from "@/lib/notifications/inapp";
import { sendEmail } from "@/lib/notifications/channels";

type State = { error?: string; ok?: string; fieldErrors?: Record<string, string> } | undefined;
const SYSTEMS = ["engine", "transmission", "brakes", "cooling", "suspension_steering", "electrical", "tires", "other"] as const;
const SOURCES = ["manufacturer_manual", "technical_bulletin", "trusted_technical", "complementary"] as const;
/** O navegador manda a quebra de linha como \r\n, que contaria dois caracteres no limite. */
const plainText = (v: FormDataEntryValue | null) => String(v ?? "").replace(/\r\n/g, "\n");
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
const WORKSHOP_STATUSES = ["pending", "approved", "suspended"] as const;

/** O banco confere papel e motivo, registra na auditoria e avisa a oficina e os clientes na mesma transação. */
export async function setWorkshopStatus(_: State, form: FormData): Promise<State> {
  const ctx = await requireStaff(["admin", "support"]);
  const p = z.object({ id: z.uuid(), status: z.enum(WORKSHOP_STATUSES), from: z.enum(WORKSHOP_STATUSES) })
    .safeParse({ id: form.get("id"), status: form.get("status"), from: form.get("from") });
  if (!p.success) return { error: "Dados inválidos. Recarregue a página." };
  const { id, status, from } = p.data;
  let reason: string | null = null;
  if (status === "suspended") {
    const r = z.string().trim().min(5, "Informe o motivo (mínimo 5 caracteres).").max(500, "O motivo pode ter até 500 caracteres.").safeParse(plainText(form.get("reason")));
    if (!r.success) return { error: "Confira o motivo.", fieldErrors: { reason: r.error.issues[0]?.message ?? "Informe o motivo." } };
    if (form.get("confirm") !== "on") return { error: "Marque a confirmação para suspender a oficina." };
    reason = r.data;
  }
  const { data, error } = await ctx.supabase.rpc("set_workshop_status", { p_ws: id, p_status: status, p_reason: reason });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath("/admin/oficinas");
  // A oficina sai da lista aberta: a mensagem vai na página, não no formulário que some.
  const back = z.object({ q: z.string().trim().min(1).max(100).optional().catch(undefined), p: z.string().regex(/^\d{1,6}$/).optional().catch(undefined) })
    .parse({ q: form.get("q") ?? undefined, p: form.get("p") ?? undefined });
  redirect(`/admin/oficinas?${new URLSearchParams({ status: from, ...(back.q ? { q: back.q } : {}), ...(back.p ? { p: back.p } : {}), feito: typeof data === "number" ? status : "igual", ...(typeof data === "number" && status === "suspended" ? { avisados: String(data) } : {}) })}`);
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
    energy: z.union([z.literal(""), z.enum(["combustion", "traction_battery"])]).transform((v) => v || null),
    is_inspection: z.boolean(),
    is_active: z.boolean(),
    sort_order: optionalInt(0, 100_000, "Ordem inválida. Use só números, como 10.").transform((v) => v ?? 0),
  }).safeParse({
    id: form.get("id") ?? "", code: form.get("code"), system: form.get("system"), name: form.get("name"),
    description: String(form.get("description") ?? ""), conditional_note: String(form.get("conditional_note") ?? ""),
    applies_to: form.getAll("applies_to").map(String), energy: form.get("energy") ?? "", is_inspection: form.get("is_inspection") === "on",
    is_active: form.get("is_active") === "on", sort_order: form.get("sort_order"),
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
const linkedText = (n: number) => (n === 1 ? "1 veículo vinculado" : `${n} veículos vinculados`);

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
  return { ok: `Modelo cadastrado. ${linkedText(r.linked)} automaticamente.` };
}

export async function saveVersion(_: State, form: FormData): Promise<State> {
  const ctx = await requireStaff(["admin"]);
  const p = z.object({
    model_id: z.uuid("Escolha o modelo."), name: z.string().trim().min(1).max(120),
    year_from: optionalInt(1900, 2100, "Ano inválido."), year_to: optionalInt(1900, 2100, "Ano inválido."), engine: optText(60),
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
  return { ok: `Versão cadastrada. ${linkedText(r.linked)}.` };
}

export async function relinkVehicles(): Promise<State> {
  const ctx = await requireStaff(["admin"]);
  const r = await relinkAndRecompute(ctx.supabase);
  if (r.error) return { error: dbErrorMessage(r.error) };
  revalidatePath("/admin/veiculos");
  return { ok: r.linked === 1 ? "1 veículo vinculado ou atualizado." : `${r.linked} veículos vinculados ou atualizados.` };
}

// ---------- Intervalos técnicos (com fonte obrigatória) -----------------------
export async function saveInterval(_: State, form: FormData): Promise<State> {
  const ctx = await requireStaff(["admin"]);
  const p = z.object({
    catalog_id: z.uuid("Escolha o item de manutenção."),
    scope: z.enum(["model", "version"]),
    target: z.uuid("Escolha o modelo ou a versão."),
    months_interval: optionalInt(1, 240, "Intervalo em meses inválido."),
    severe_months_interval: optionalInt(1, 240, "Intervalo em meses inválido."),
    year_from: optionalInt(1900, 2100, "Ano inválido."), year_to: optionalInt(1900, 2100, "Ano inválido."),
    usage_conditions: optText(500), technical_notes: optText(2000),
    source_type: z.enum(SOURCES),
    source_reference: z.string().trim().min(5, "Informe a referência da fonte (documento, edição, página).").max(500),
    confidence: z.enum(["high", "medium", "low"]),
  }).safeParse({
    catalog_id: form.get("catalog_id"), scope: form.get("scope"), target: form.get(form.get("scope") === "version" ? "version_id" : "model_id"),
    months_interval: form.get("months_interval") ?? "",
    severe_months_interval: form.get("severe_months_interval") ?? "",
    year_from: form.get("year_from") ?? "", year_to: form.get("year_to") ?? "",
    usage_conditions: String(form.get("usage_conditions") ?? ""), technical_notes: String(form.get("technical_notes") ?? ""),
    source_type: form.get("source_type"), source_reference: String(form.get("source_reference") ?? ""), confidence: form.get("confidence"),
  });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Dados inválidos." };
  const km = parseKm(form.get("km_interval"), { min: 1 });
  const severeKm = parseKm(form.get("severe_km_interval"), { min: 1 });
  const bad = numberErrors({ km_interval: km, severe_km_interval: severeKm });
  if (bad) return bad;
  const d = { ...p.data, km_interval: km.value, severe_km_interval: severeKm.value };
  if (d.km_interval == null && d.months_interval == null) return { error: "Informe o intervalo em km, em meses ou ambos." };
  const { scope, target, ...rest } = d;
  const { error } = await ctx.supabase.from("maintenance_intervals").insert({
    ...rest, model_id: scope === "model" ? target : null, version_id: scope === "version" ? target : null, created_by: ctx.user.id,
  });
  if (error) return { error: dbErrorMessage(error.message) };
  const n = await recomputeWhere(scope === "model" ? "model_id" : "version_id", target);
  revalidatePath("/admin/intervalos");
  return { ok: `Intervalo publicado (auditado). Previsões de ${n} ${n === 1 ? "veículo" : "veículos"} recalculadas.` };
}

export async function deactivateInterval(_: State, form: FormData): Promise<State> {
  const ctx = await requireStaff(["admin"]);
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { error: "Dados inválidos." };
  const { data, error } = await ctx.supabase.from("maintenance_intervals").update({ is_active: false }).eq("id", id.data).is("vehicle_id", null).select("model_id, version_id").maybeSingle();
  if (error) return { error: "Não foi possível desativar. O intervalo continua valendo. Tente de novo." };
  if (data?.model_id) await recomputeWhere("model_id", data.model_id);
  if (data?.version_id) await recomputeWhere("version_id", data.version_id);
  revalidatePath("/admin/intervalos");
  return undefined;
}

// ---------- Etapa 4: usuários e níveis de acesso -------------------------------
const ROLES = ["user", "support", "moderator", "finance", "admin", "super_admin"] as const;

export async function setPlatformRole(_: State, form: FormData): Promise<State> {
  const ctx = await requireStaff(["super_admin"]);
  const p = z.object({ id: z.uuid(), role: z.enum(ROLES) }).safeParse({ id: form.get("id"), role: form.get("role") });
  if (!p.success) return { error: "Dados inválidos." };
  // A função no banco só aceita super_admin, bloqueia o próprio usuário e o último super_admin; a troca é auditada por gatilho.
  const { error } = await ctx.supabase.rpc("admin_set_platform_role", { p_user: p.data.id, p_role: p.data.role });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath("/admin/usuarios");
  return { ok: "Nível de acesso atualizado." };
}

/** Bloqueia ou libera o acesso (login) pelo Auth do Supabase, com motivo registrado na auditoria. */
export async function setUserAccess(_: State, form: FormData): Promise<State> {
  const ctx = await requireStaff(["admin", "support"]);
  const p = z.object({ id: z.uuid(), block: z.enum(["1", "0"]), reason: z.string().trim().min(5, "Informe o motivo (mínimo 5 caracteres).").max(500) })
    .safeParse({ id: form.get("id"), block: form.get("block"), reason: form.get("reason") ?? "" });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Dados inválidos." };
  if (p.data.id === ctx.user.id) return { error: "Você não pode bloquear o seu próprio acesso." };
  const admin = createAdminClient(); // papel já verificado acima
  const { data: target } = await admin.from("profiles").select("platform_role").eq("id", p.data.id).maybeSingle();
  if (!target) return { error: "Usuário não encontrado." };
  if ((target as { platform_role: string }).platform_role !== "user" && ctx.profile?.platform_role !== "super_admin") return { error: "Só o super administrador bloqueia contas da equipe." };
  // Auditoria primeiro: se o registro falhar, nada é alterado.
  const block = p.data.block === "1";
  const { error: auditError } = await ctx.supabase.rpc("admin_log_action", {
    p_action: block ? "user.access_blocked" : "user.access_restored", p_entity: "auth.users", p_entity_id: p.data.id, p_meta: { reason: p.data.reason },
  });
  if (auditError) return { error: dbErrorMessage(auditError.message) };
  const { error } = await admin.auth.admin.updateUserById(p.data.id, { ban_duration: block ? "876000h" : "none" });
  if (error) return { error: "Não foi possível alterar o acesso no serviço de autenticação." };
  revalidatePath("/admin/usuarios");
  return { ok: block ? "Acesso bloqueado. As sessões atuais expiram em até 1 hora." : "Acesso liberado." };
}

// ---------- Etapa 4: assinaturas -------------------------------------------------
export async function changeOrgPlan(_: State, form: FormData): Promise<State> {
  const ctx = await requireStaff(["admin", "finance"]);
  const p = z.object({ org: z.uuid(), plan: z.string().regex(/^[a-z0-9_]{2,40}$/) }).safeParse({ org: form.get("org"), plan: form.get("plan") });
  if (!p.success) return { error: "Dados inválidos." };
  const [{ data: current }, { data: sub }] = await Promise.all([
    ctx.supabase.rpc("org_current_plan", { p_org: p.data.org }).single<{ id: string; code: string }>(),
    ctx.supabase.from("subscriptions").select("plan_id").eq("org_id", p.data.org).in("status", ["trialing", "active", "past_due"]).maybeSingle<{ plan_id: string }>(),
  ]);
  // Plano suspenso por falta de pagamento difere do contratado: nesse caso a mudança segue.
  if (current?.code === p.data.plan && (!sub || sub.plan_id === current.id)) return { error: "A conta já está neste plano." };
  const r = await changePlanStoppingBilling(p.data.org, p.data.plan, ctx.user.id);
  if (r.error) return { error: r.error };
  revalidatePath("/admin/assinaturas");
  return { ok: `Plano alterado e registrado no histórico da assinatura.${r.stopped ? " A cobrança no Asaas foi cancelada. Para voltar a cobrar, o titular precisa contratar de novo." : ""}` };
}

// ---------- Devoluções ------------------------------------------------------------
const REFUND_TEXT: Record<RefundState, string> = {
  sending: "O Asaas não respondeu. Não peça de novo: em alguns minutos, use Conferir no Asaas para saber se o pedido chegou.",
  processing: "O Asaas aceitou o pedido. A devolução só aparece como concluída quando ele confirmar.",
  awaiting_payer: "Pedido aberto. No boleto, o dinheiro só volta depois que a pessoa preencher os dados no link do Asaas. Envie o link para ela.",
  done: "O Asaas confirmou a devolução.",
  failed: "A devolução não foi feita.",
};

/** Dinheiro só sai por aqui, com clique de quem é do financeiro ou super administrador. O banco confere papel, duas etapas, valor e repetição. */
export async function refundPaymentAction(_: State, form: FormData): Promise<State> {
  const ctx = await requireStaff(["finance"]);
  const p = z.object({ payment: z.uuid(), amount: z.coerce.number().int().positive(), reason: z.string().trim().min(5, "Informe o motivo (mínimo 5 caracteres).").max(300), confirm: z.literal("on", "Marque a confirmação para devolver.") })
    .safeParse({ payment: form.get("payment"), amount: form.get("amount"), reason: form.get("reason") ?? "", confirm: form.get("confirm") });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Dados inválidos." };
  if (!integrations.payments) return { error: "A cobrança pelo Asaas está desligada. Configure as credenciais antes de devolver." };
  const { data: id, error } = await ctx.supabase.rpc("request_payment_refund", { p_payment: p.data.payment, p_amount_cents: p.data.amount, p_reason: p.data.reason });
  if (error) return { error: dbErrorMessage(error.message) };
  try {
    const r = await sendRefund(createAdminClient(), id as string); // papel conferido no banco, na linha acima
    revalidatePath("/admin", "layout");
    if (r.state === "failed") return { error: `O Asaas recusou a devolução: ${r.error ?? "sem motivo informado"}. Nada foi devolvido.` };
    return r.state === "sending" ? { error: REFUND_TEXT.sending } : { ok: REFUND_TEXT[r.state] };
  } catch (e) {
    console.error("[easycare] devolução sem registro da resposta", id, e instanceof Error ? e.message : e);
    revalidatePath("/admin", "layout");
    return { error: REFUND_TEXT.sending };
  }
}

export async function checkRefundAction(_: State, form: FormData): Promise<State> {
  await requireStaff(["finance"]);
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { error: "Dados inválidos." };
  if (!integrations.payments) return { error: "A cobrança pelo Asaas está desligada." };
  try {
    const state = await checkRefund(createAdminClient(), id.data);
    revalidatePath("/admin", "layout");
    return state === "sending" ? { ok: "O Asaas ainda não mostra esta devolução. Se continuar assim depois de 10 minutos, confira de novo." } : { ok: REFUND_TEXT[state] };
  } catch (e) {
    console.error("[easycare] conferência de devolução", e instanceof Error ? e.message : e);
    return { error: "Não foi possível falar com o Asaas agora. Tente de novo em alguns minutos." };
  }
}

// ---------- Etapa 4: moderação e LGPD ------------------------------------------
const STALE = "Este item mudou ou não existe mais. Atualize a página.";

export async function setReviewHidden(_: State, form: FormData): Promise<State> {
  const ctx = await requireStaff(["moderator", "admin"]);
  const p = z.object({ id: z.uuid(), hidden: z.enum(["1", "0"]) }).safeParse({ id: form.get("id"), hidden: form.get("hidden") });
  if (!p.success) return { error: "Dados inválidos." };
  const { data, error } = await ctx.supabase.from("reviews").update({ is_hidden: p.data.hidden === "1" }).eq("id", p.data.id).select("id");
  if (error) return { error: dbErrorMessage(error.message) };
  if (data.length === 0) return { error: STALE };
  revalidatePath("/admin/moderacao");
  return undefined;
}

export async function handleListingReport(_: State, form: FormData): Promise<State> {
  const ctx = await requireStaff(["moderator", "admin"]);
  const p = z.object({ id: z.uuid(), status: z.enum(["dismissed", "actioned", "open"]) }).safeParse({ id: form.get("id"), status: form.get("status") });
  if (!p.success) return { error: "Dados inválidos." };
  // Outra pessoa da equipe pode ter decidido com esta tela aberta: a decisão dela não é trocada sem aviso.
  const change = ctx.supabase.from("listing_reports").update({ status: p.data.status }).eq("id", p.data.id);
  const { data, error } = await (p.data.status === "open" ? change.neq("status", "open") : change.eq("status", "open")).select("id");
  if (error) return { error: dbErrorMessage(error.message) };
  if (data.length === 0) return { error: p.data.status === "open" ? "Esta denúncia já está aberta. Atualize a página." : "Esta denúncia já foi decidida por outra pessoa da equipe. Atualize a página." };
  revalidatePath("/admin/moderacao");
  return undefined;
}

/** A função do banco confere o papel (financeiro ou administrador) e registra na auditoria. */
export async function resolveBillingAlert(_: State, form: FormData): Promise<State> {
  const ctx = await requireStaff(["admin", "finance"]);
  const id = z.coerce.number().int().positive().safeParse(form.get("id"));
  if (!id.success) return { error: "Dados inválidos." };
  const { error } = await ctx.supabase.rpc("resolve_billing_alert", { p_id: id.data });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath("/admin", "layout");
  return { ok: "Marcado como conferido." };
}

const LGPD_FOOTER = "Você recebe este e-mail porque fez um pedido de privacidade no EasyCARe.";

/** Envia a resposta inteira quando há provedor de e-mail. Falha não desfaz a resposta, que já está gravada. */
async function emailAnswer(to: string | undefined, subject: string, response: string, link?: string): Promise<boolean> {
  if (!integrations.email || !to) return false;
  try {
    const r = await sendEmail(to, subject, response, link, LGPD_FOOTER);
    if (r.status !== "sent") console.error("[easycare] resposta LGPD não enviada por e-mail:", r.error);
    return r.status === "sent";
  } catch (e) {
    console.error("[easycare] resposta LGPD não enviada por e-mail:", e instanceof Error ? e.message : e);
    return false;
  }
}

/** A exclusão tira o e-mail do banco. Quem atende confirma aqui que já respondeu à pessoa; o banco grava quem e quando. */
export async function markRequesterContacted(_: State, form: FormData): Promise<State> {
  const ctx = await requireStaff(["support", "admin"]);
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { error: "Dados inválidos." };
  const { error } = await ctx.supabase.from("data_subject_requests").update({ contacted_at: new Date().toISOString() })
    .eq("id", id.data).eq("kind", "deletion").in("status", ["open", "in_progress"]).is("contacted_at", null);
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath("/admin/moderacao");
  return { ok: "Contato marcado como feito." };
}

/** Concluir um pedido de exclusão apaga os dados pessoais e o acesso em uma transação no banco. O banco exige administrador e o contato já feito. */
async function deleteAccount(actor: string, r: { id: string; user: string; response: string }, confirmed: boolean): Promise<State> {
  if (!confirmed) return { error: "Marque a confirmação: concluir este pedido exclui a conta e não pode ser desfeito." };
  const admin = createAdminClient();
  const { data: person } = await admin.auth.admin.getUserById(r.user); // lido antes: depois da exclusão não há mais e-mail
  const { error } = await admin.rpc("anonymize_user", { p_user: r.user, p_actor: actor, p_request: r.id, p_response: r.response });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath("/admin/moderacao");
  const sent = await emailAnswer(person.user?.email, "Sua conta no EasyCARe foi excluída", r.response);
  return { ok: sent ? "Conta excluída e resposta enviada por e-mail ao titular." : "Conta excluída. O contato com o titular já estava registrado." };
}

export async function answerDataRequest(_: State, form: FormData): Promise<State> {
  const ctx = await requireStaff(["support", "admin"]);
  const p = z.object({ id: z.uuid(), status: z.enum(["in_progress", "completed", "rejected"]), response: z.string().trim().max(4000, "A resposta pode ter até 4.000 caracteres.") })
    .safeParse({ id: form.get("id"), status: form.get("status"), response: plainText(form.get("response")) });
  if (!p.success) return { error: p.error.issues.find((i) => i.path[0] === "response")?.message ?? "Dados inválidos." };
  if (p.data.status !== "in_progress" && p.data.response.length < 10) return { error: "Escreva a resposta enviada ao titular (mínimo 10 caracteres)." };
  const { data } = await ctx.supabase.from("data_subject_requests").select("user_id, kind").eq("id", p.data.id).single();
  const req = data as { user_id: string; kind: string } | null;
  if (!req) return { error: "Pedido não encontrado. Recarregue a página." };
  if (req.kind === "deletion" && p.data.status === "completed") {
    return deleteAccount(ctx.user.id, { id: p.data.id, user: req.user_id, response: p.data.response }, form.get("confirm") === "on");
  }
  const { error } = await ctx.supabase.from("data_subject_requests").update({ status: p.data.status, response: p.data.response || null }).eq("id", p.data.id);
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath("/admin/moderacao");
  if (p.data.status === "in_progress") return { ok: "Solicitação atualizada." };
  const link = "/app/configuracoes#solicitacoes";
  await notifyUsers([req.user_id], {
    kind: "system", title: p.data.status === "completed" ? "Sua solicitação de dados foi concluída" : "Sua solicitação de dados foi respondida",
    body: "Leia a resposta completa em Configurações, na parte Privacidade e dados.", link,
  });
  const to = integrations.email ? (await createAdminClient().auth.admin.getUserById(req.user_id)).data.user?.email : undefined;
  const sent = await emailAnswer(to, "Resposta ao seu pedido de privacidade no EasyCARe", p.data.response, link);
  return { ok: `Solicitação respondida. O titular lê a resposta inteira em Configurações.${sent ? " Ela também foi enviada por e-mail." : integrations.email ? " O e-mail não foi enviado." : ""}` };
}
