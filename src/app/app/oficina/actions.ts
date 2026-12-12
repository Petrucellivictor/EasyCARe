"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getContext } from "@/lib/auth";
import { ACTIVE_WS_COOKIE, canManageWorkshop, getWorkshopMemberships, requireWorkshop } from "@/lib/workshop";
import { dbErrorMessage } from "@/lib/validation";
import { brasiliaLocalToIso, formatDateTime, parseMoneyToCents } from "@/lib/format";
import { CHECKLIST_TEMPLATE, SO_NEXT, SO_STATUS_LABEL } from "@/lib/labels";
import { notifyUsers, orgDecisionMakers } from "@/lib/notifications/inapp";
import { safeRecompute } from "@/lib/vehicles";
import { VEHICLE_TYPES } from "@/lib/validation";
import type { ServiceOrderStatus } from "@/lib/types";

type State = { error?: string; ok?: string } | undefined;
const uuid = z.uuid();
const optText = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));

// ---------- Cadastro e perfil da oficina ---------------------------------
const workshopSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome da oficina.").max(120),
  legal_name: optText(160),
  cnpj: z.string().transform((v) => v.replace(/\D/g, "")).refine((v) => v === "" || v.length === 14, "CNPJ deve ter 14 dígitos.").transform((v) => v || null),
  phone: optText(30),
  email: z.union([z.literal(""), z.email("E-mail inválido.")]).transform((v) => v || null),
  street: optText(160), number: optText(20), district: optText(80), city: optText(80),
  state: z.string().trim().toUpperCase().refine((v) => v === "" || /^[A-Z]{2}$/.test(v), "UF com 2 letras.").transform((v) => v || null),
  postal_code: optText(12),
  description: optText(2000),
  specialties: z.array(z.string().trim().min(1).max(60)).max(20),
  vehicle_types: z.array(z.enum(VEHICLE_TYPES)).min(1, "Marque ao menos um tipo de veículo atendido."),
});
function readWorkshop(form: FormData) {
  return workshopSchema.safeParse({
    name: form.get("name") ?? "", legal_name: form.get("legal_name") ?? "", cnpj: String(form.get("cnpj") ?? ""),
    phone: form.get("phone") ?? "", email: String(form.get("email") ?? "").trim(), street: form.get("street") ?? "",
    number: form.get("number") ?? "", district: form.get("district") ?? "", city: form.get("city") ?? "",
    state: String(form.get("state") ?? ""), postal_code: form.get("postal_code") ?? "", description: form.get("description") ?? "",
    specialties: String(form.get("specialties") ?? "").split(",").map((s) => s.trim()).filter(Boolean),
    vehicle_types: form.getAll("vehicle_types").map(String),
  });
}

export async function createWorkshop(_: State, form: FormData): Promise<State> {
  const ctx = await getContext();
  const p = readWorkshop(form);
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Revise os dados." };
  const d = p.data;
  const { data, error } = await ctx.supabase.rpc("create_workshop", {
    p_name: d.name, p_legal_name: d.legal_name, p_cnpj: d.cnpj, p_phone: d.phone, p_email: d.email,
    p_street: d.street, p_number: d.number, p_district: d.district, p_city: d.city, p_state: d.state, p_postal_code: d.postal_code,
    p_description: d.description, p_specialties: d.specialties, p_vehicle_types: d.vehicle_types,
  });
  if (error || typeof data !== "string") return { error: error?.message.includes("workshops_cnpj_key") ? "Já existe oficina com este CNPJ." : dbErrorMessage(error?.message) };
  (await cookies()).set(ACTIVE_WS_COOKIE, data, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
  revalidatePath("/app", "layout");
  redirect("/app/oficina?nova=1");
}

export async function updateWorkshop(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  if (!canManageWorkshop(w.wsRole)) return { error: "Somente responsável ou gerente altera os dados da oficina." };
  const p = readWorkshop(form);
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Revise os dados." };
  const { error } = await w.supabase.from("workshops").update(p.data).eq("id", w.workshop.id);
  if (error) return { error: error.message.includes("workshops_cnpj_key") ? "Já existe oficina com este CNPJ." : dbErrorMessage(error.message) };
  revalidatePath("/app", "layout");
  return { ok: "Dados da oficina salvos." };
}

export async function switchWorkshop(form: FormData) {
  const id = String(form.get("workshop_id") ?? "");
  const list = await getWorkshopMemberships();
  if (!list.some((m) => m.workshop_id === id)) return;
  (await cookies()).set(ACTIVE_WS_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
  revalidatePath("/app", "layout");
  redirect("/app/oficina");
}

// ---------- Equipe ----------------------------------------------------------
export async function addEmployee(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  const p = z.object({ email: z.email("E-mail inválido."), role: z.enum(["manager", "mechanic", "attendant"]) })
    .safeParse({ email: String(form.get("email") ?? "").trim(), role: form.get("role") });
  if (!p.success) return { error: p.error.issues[0]?.message };
  const { error } = await w.supabase.rpc("add_workshop_employee", { p_ws: w.workshop.id, p_email: p.data.email, p_role: p.data.role });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath("/app/oficina/equipe");
  return { ok: "Pessoa adicionada à equipe." };
}

export async function setEmployee(form: FormData) {
  const w = await requireWorkshop();
  const userId = uuid.safeParse(form.get("user_id"));
  if (!userId.success || w.wsRole !== "owner") return;
  const role = z.enum(["manager", "mechanic", "attendant"]).safeParse(form.get("role"));
  const patch: { role?: string; is_active?: boolean } = {};
  if (role.success) patch.role = role.data;
  if (form.get("active") === "0") patch.is_active = false;
  if (form.get("active") === "1") patch.is_active = true;
  await w.supabase.from("workshop_employees").update(patch).eq("workshop_id", w.workshop.id).eq("user_id", userId.data);
  revalidatePath("/app/oficina/equipe");
}

// ---------- Serviços e preços ------------------------------------------------
export async function saveService(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  if (!canManageWorkshop(w.wsRole)) return { error: "Somente responsável ou gerente altera os serviços." };
  const p = z.object({
    id: z.union([z.literal(""), z.uuid()]),
    name: z.string().trim().min(2, "Informe o nome do serviço.").max(120),
    description: optText(500),
    catalog_id: z.union([z.literal(""), z.uuid()]).transform((v) => v || null),
    duration_minutes: z.coerce.number().int().min(0).max(10000),
  }).safeParse({
    id: form.get("id") ?? "", name: form.get("name"), description: form.get("description") ?? "",
    catalog_id: form.get("catalog_id") ?? "", duration_minutes: form.get("duration_minutes") || 0,
  });
  if (!p.success) return { error: p.error.issues[0]?.message };
  const priceRaw = String(form.get("price_from") ?? "").trim();
  const row = {
    workshop_id: w.workshop.id, name: p.data.name, description: p.data.description, catalog_id: p.data.catalog_id,
    duration_minutes: p.data.duration_minutes || null, price_from_cents: priceRaw ? parseMoneyToCents(priceRaw) : null,
  };
  const { error } = p.data.id
    ? await w.supabase.from("workshop_services").update(row).eq("id", p.data.id).eq("workshop_id", w.workshop.id)
    : await w.supabase.from("workshop_services").insert(row);
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath("/app/oficina/servicos");
  return { ok: "Serviço salvo." };
}

export async function toggleService(form: FormData) {
  const w = await requireWorkshop();
  const id = uuid.safeParse(form.get("id"));
  if (!id.success || !canManageWorkshop(w.wsRole)) return;
  await w.supabase.from("workshop_services").update({ is_active: form.get("active") === "1" }).eq("id", id.data).eq("workshop_id", w.workshop.id);
  revalidatePath("/app/oficina/servicos");
}

// ---------- Agenda -----------------------------------------------------------
export async function respondAppointment(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  const p = z.object({ id: z.uuid(), action: z.enum(["confirm", "decline", "propose", "no_show", "cancel"]), note: optText(1000) })
    .safeParse({ id: form.get("id"), action: form.get("action"), note: form.get("note") ?? "" });
  if (!p.success) return { error: "Ação inválida." };
  const patch: Record<string, string | null> = { response_note: p.data.note };
  if (p.data.action === "confirm") patch.status = "confirmed";
  if (p.data.action === "decline") patch.status = "declined";
  if (p.data.action === "no_show") patch.status = "no_show";
  if (p.data.action === "cancel") patch.status = "canceled";
  if (p.data.action === "propose") {
    const iso = brasiliaLocalToIso(String(form.get("proposed_start") ?? ""));
    if (!iso) return { error: "Informe a data e hora da proposta." };
    patch.status = "reschedule_proposed";
    patch.confirmed_start = iso;
  }
  const { data, error } = await w.supabase.from("appointments").update(patch).eq("id", p.data.id).eq("workshop_id", w.workshop.id)
    .select("requested_by, org_id, vehicle_id, status, confirmed_start").single();
  if (error) return { error: dbErrorMessage(error.message) };
  const msg: Record<string, string> = {
    confirmed: `${w.workshop.name} confirmou seu agendamento para ${formatDateTime(data.confirmed_start)}.`,
    declined: `${w.workshop.name} não pôde aceitar seu agendamento.${p.data.note ? ` Motivo: ${p.data.note}` : ""}`,
    reschedule_proposed: `${w.workshop.name} propôs um novo horário: ${formatDateTime(data.confirmed_start)}. Aceite ou cancele no app.`,
    canceled: `${w.workshop.name} cancelou o agendamento.${p.data.note ? ` Motivo: ${p.data.note}` : ""}`,
    no_show: `${w.workshop.name} registrou que o veículo não compareceu ao agendamento.`,
  };
  await notifyUsers([data.requested_by], { kind: "appointment", title: "Agendamento atualizado", body: msg[data.status] ?? "Seu agendamento foi atualizado.", link: "/app/agendamentos", orgId: data.org_id, vehicleId: data.vehicle_id });
  revalidatePath("/app/oficina/agenda");
  revalidatePath("/app/oficina/solicitacoes");
  return { ok: "Agendamento atualizado." };
}

// ---------- Ordens de serviço -------------------------------------------------
export async function openServiceOrder(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  const p = z.object({
    vehicle_id: z.uuid("Escolha o veículo."),
    appointment_id: z.union([z.literal(""), z.uuid()]).transform((v) => v || null),
    entry_km: z.union([z.literal(""), z.coerce.number().int().min(0).max(5_000_000)]).transform((v) => (v === "" ? null : v)),
    requested: optText(2000),
  }).safeParse({ vehicle_id: form.get("vehicle_id"), appointment_id: form.get("appointment_id") ?? "", entry_km: String(form.get("entry_km") ?? "").replace(/\D/g, ""), requested: form.get("requested") ?? "" });
  if (!p.success) return { error: p.error.issues[0]?.message };
  const { data, error } = await w.supabase.rpc("open_service_order", {
    p_ws: w.workshop.id, p_vehicle: p.data.vehicle_id, p_appointment: p.data.appointment_id, p_entry_km: p.data.entry_km, p_requested: p.data.requested,
  });
  if (error || typeof data !== "string") return { error: dbErrorMessage(error?.message) };
  const { data: v } = await w.supabase.from("vehicles").select("org_id").eq("id", p.data.vehicle_id).single();
  if (v) await notifyUsers(await orgDecisionMakers(v.org_id), { kind: "service_order", title: "Veículo recebido na oficina", body: `${w.workshop.name} abriu uma ordem de serviço para o seu veículo.`, link: `/app/agendamentos/os/${data}`, orgId: v.org_id, vehicleId: p.data.vehicle_id });
  redirect(`/app/oficina/os/${data}`);
}

async function loadSo(id: string) {
  const w = await requireWorkshop();
  const { data } = await w.supabase.from("service_orders").select("id, number, status, vehicle_id, workshop_id, vehicles(org_id)").eq("id", id).eq("workshop_id", w.workshop.id).maybeSingle();
  const so = data as unknown as { id: string; number: number; status: ServiceOrderStatus; vehicle_id: string; vehicles: { org_id: string } | null } | null;
  return { w, so };
}

export async function updateSoDetails(_: State, form: FormData): Promise<State> {
  const { w, so } = await loadSo(String(form.get("id")));
  if (!so) return { error: "OS não encontrada." };
  const est = String(form.get("estimated_completion") ?? "");
  const tech = String(form.get("technician_id") ?? "");
  const patch = {
    diagnosis: String(form.get("diagnosis") ?? "").trim() || null,
    recommended_services: String(form.get("recommended_services") ?? "").trim() || null,
    estimated_completion: est ? brasiliaLocalToIso(est) : null,
    technician_id: uuid.safeParse(tech).success ? tech : null,
    discount_cents: parseMoneyToCents(String(form.get("discount") ?? "")),
  };
  const { error } = await w.supabase.from("service_orders").update(patch).eq("id", so.id);
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath(`/app/oficina/os/${so.id}`);
  return { ok: "OS atualizada." };
}

export async function setSoStatus(_: State, form: FormData): Promise<State> {
  const { w, so } = await loadSo(String(form.get("id")));
  if (!so) return { error: "OS não encontrada." };
  const next = String(form.get("status")) as ServiceOrderStatus;
  if (!SO_NEXT[so.status].includes(next)) return { error: "Mudança de status não permitida." };
  const { error } = await w.supabase.from("service_orders").update({ status: next }).eq("id", so.id);
  if (error) return { error: dbErrorMessage(error.message) };
  if (so.vehicles && ["awaiting_approval", "ready_for_pickup", "canceled", "completed"].includes(next)) {
    const body = next === "awaiting_approval" ? `O orçamento da OS ${so.number} está pronto. Revise e aprove os itens no app.`
      : `OS ${so.number}: ${SO_STATUS_LABEL[next]}.`;
    await notifyUsers(await orgDecisionMakers(so.vehicles.org_id), { kind: "service_order", title: next === "awaiting_approval" ? "Orçamento aguardando sua aprovação" : `OS ${so.number} atualizada`, body, link: `/app/agendamentos/os/${so.id}`, orgId: so.vehicles.org_id, vehicleId: so.vehicle_id });
  }
  revalidatePath(`/app/oficina/os/${so.id}`);
  return { ok: `Status: ${SO_STATUS_LABEL[next]}.` };
}

export async function addSoItem(_: State, form: FormData): Promise<State> {
  const { w, so } = await loadSo(String(form.get("id")));
  if (!so) return { error: "OS não encontrada." };
  const p = z.object({
    kind: z.enum(["part", "labor"]),
    description: z.string().trim().min(2, "Descreva o item.").max(200),
    catalog_id: z.union([z.literal(""), z.uuid()]).transform((v) => v || null),
    part_brand: optText(80), part_reference: optText(80),
    quantity: z.coerce.number().positive("Quantidade deve ser maior que zero.").max(100000),
  }).safeParse({
    kind: form.get("kind"), description: form.get("description"), catalog_id: form.get("catalog_id") ?? "",
    part_brand: form.get("part_brand") ?? "", part_reference: form.get("part_reference") ?? "",
    quantity: String(form.get("quantity") || "1").replace(",", "."),
  });
  if (!p.success) return { error: p.error.issues[0]?.message };
  const { error } = await w.supabase.from("service_order_items").insert({
    service_order_id: so.id, ...p.data, unit_price_cents: parseMoneyToCents(String(form.get("unit_price") ?? "")),
  });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath(`/app/oficina/os/${so.id}`);
  return { ok: "Item adicionado. Ele fica pendente até o cliente aprovar." };
}

export async function removeSoItem(form: FormData) {
  const { w, so } = await loadSo(String(form.get("id")));
  const item = uuid.safeParse(form.get("item_id"));
  if (!so || !item.success) return;
  await w.supabase.from("service_order_items").delete().eq("id", item.data).eq("service_order_id", so.id);
  revalidatePath(`/app/oficina/os/${so.id}`);
}

export async function saveChecklist(_: State, form: FormData): Promise<State> {
  const { w, so } = await loadSo(String(form.get("id")));
  if (!so) return { error: "OS não encontrada." };
  const kind = z.enum(["check_in", "check_out"]).safeParse(form.get("kind"));
  if (!kind.success) return { error: "Tipo de checklist inválido." };
  const kmRaw = String(form.get("km") ?? "").replace(/\D/g, "");
  const fuelRaw = String(form.get("fuel_level") ?? "");
  const header = {
    service_order_id: so.id, kind: kind.data, performed_by: w.user.id, performed_at: new Date().toISOString(),
    km: kmRaw ? Number(kmRaw) : null, fuel_level: fuelRaw === "" ? null : Math.min(100, Math.max(0, Number(fuelRaw))),
    notes: String(form.get("notes") ?? "").trim() || null,
  };
  const { data: existing } = await w.supabase.from("checklists").select("id").eq("service_order_id", so.id).eq("kind", kind.data).maybeSingle();
  let checklistId = existing?.id as string | undefined;
  if (checklistId) {
    const { error } = await w.supabase.from("checklists").update(header).eq("id", checklistId);
    if (error) return { error: dbErrorMessage(error.message) };
    const { error: delErr } = await w.supabase.from("checklist_items").delete().eq("checklist_id", checklistId);
    if (delErr) return { error: dbErrorMessage(delErr.message) };
  } else {
    const { data, error } = await w.supabase.from("checklists").insert(header).select("id").single();
    if (error) return { error: dbErrorMessage(error.message) };
    checklistId = data.id as string;
  }
  const items = CHECKLIST_TEMPLATE.flatMap(({ section, items: labels }) => labels.map((label, idx) => {
    const key = `${section}::${idx}`;
    const status = String(form.get(`s:${key}`) ?? "ok");
    return { checklist_id: checklistId, section, label, status: ["ok", "attention", "damaged", "na"].includes(status) ? status : "ok", note: String(form.get(`n:${key}`) ?? "").trim() || null };
  }));
  const { error: itemsErr } = await w.supabase.from("checklist_items").insert(items);
  if (itemsErr) return { error: dbErrorMessage(itemsErr.message) };
  if (so.vehicles) await notifyUsers(await orgDecisionMakers(so.vehicles.org_id), { kind: "service_order", title: `Checklist da OS ${so.number}`, body: "A oficina registrou um checklist do seu veículo. Confira e confirme no app.", link: `/app/agendamentos/os/${so.id}`, orgId: so.vehicles.org_id, vehicleId: so.vehicle_id });
  revalidatePath(`/app/oficina/os/${so.id}`);
  return { ok: "Checklist salvo. O cliente pode conferir e confirmar." };
}

export async function addWarranty(_: State, form: FormData): Promise<State> {
  const { w, so } = await loadSo(String(form.get("id")));
  if (!so) return { error: "OS não encontrada." };
  const p = z.object({
    part_name: z.string().trim().min(2, "Informe a peça ou serviço.").max(160),
    manufacturer: optText(80), reference: optText(80), lot_number: optText(80),
    installed_at: z.iso.date("Data de instalação inválida."),
    warranty_until: z.union([z.literal(""), z.iso.date()]).transform((v) => v || null),
    km_limit: z.union([z.literal(""), z.coerce.number().int().positive()]).transform((v) => (v === "" ? null : v)),
    conditions: optText(1000),
    service_order_item_id: z.union([z.literal(""), z.uuid()]).transform((v) => v || null),
  }).safeParse({
    part_name: form.get("part_name"), manufacturer: form.get("manufacturer") ?? "", reference: form.get("reference") ?? "",
    lot_number: form.get("lot_number") ?? "", installed_at: form.get("installed_at"), warranty_until: form.get("warranty_until") ?? "",
    km_limit: String(form.get("km_limit") ?? "").replace(/\D/g, ""), conditions: form.get("conditions") ?? "",
    service_order_item_id: form.get("service_order_item_id") ?? "",
  });
  if (!p.success) return { error: p.error.issues[0]?.message };
  if (!p.data.warranty_until && !p.data.km_limit) return { error: "Informe a validade (data) ou o limite de km da garantia." };
  const { error } = await w.supabase.from("warranties").insert({ ...p.data, vehicle_id: so.vehicle_id, workshop_id: w.workshop.id, created_by: w.user.id });
  if (error) return { error: error.message.includes("warranty_until") ? "A validade não pode ser anterior à instalação." : dbErrorMessage(error.message) };
  revalidatePath(`/app/oficina/os/${so.id}`);
  return { ok: "Garantia registrada no veículo." };
}

export async function deliverServiceOrder(_: State, form: FormData): Promise<State> {
  const { w, so } = await loadSo(String(form.get("id")));
  if (!so) return { error: "OS não encontrada." };
  const km = Number(String(form.get("exit_km") ?? "").replace(/\D/g, ""));
  if (!Number.isFinite(km) || km <= 0) return { error: "Informe a quilometragem de saída." };
  const catalogIds = form.getAll("catalog_ids").map(String).filter((v) => uuid.safeParse(v).success);
  const { error } = await w.supabase.rpc("deliver_service_order", { p_so: so.id, p_exit_km: km, p_catalog_ids: catalogIds });
  if (error) return { error: dbErrorMessage(error.message) };
  await safeRecompute(so.vehicle_id);
  if (so.vehicles) await notifyUsers(await orgDecisionMakers(so.vehicles.org_id), { kind: "service_order", title: `OS ${so.number} entregue`, body: `O serviço foi registrado no histórico do seu veículo. Conte como foi o atendimento de ${w.workshop.name}.`, link: `/app/agendamentos/os/${so.id}`, orgId: so.vehicles.org_id, vehicleId: so.vehicle_id });
  revalidatePath(`/app/oficina/os/${so.id}`);
  return { ok: "Veículo entregue e serviço registrado no histórico do cliente." };
}
