"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getContext } from "@/lib/auth";
import { ACTIVE_WS_COOKIE, canManageWorkshop, getWorkshopMemberships, requireWorkshop } from "@/lib/workshop";
import { dbErrorMessage } from "@/lib/validation";
import { brasiliaLocalToIso, formatDate, formatDateTime, isoToBrasiliaLocal } from "@/lib/format";
import { numberErrors, parseMoney, parseQuantity, parseUsage, parseWhole } from "@/lib/form-numbers";
import { SO_NEXT, SO_STATUS_LABEL, WORKSHOP_ROLE_LABEL, workshopChecklist } from "@/lib/labels";
import { notifyUsers, orgDecisionMakers } from "@/lib/notifications/inapp";
import { safeRecompute } from "@/lib/vehicles";
import { receiveUploads } from "@/lib/uploads";
import { pickedFiles, uploadWorkshopFile, validateFiles, WORKSHOP_BUCKET } from "@/lib/workshop-files";
import { proposalHoursWarning, readOpeningHours } from "@/lib/workshop-hours";
import { VEHICLE_TYPES } from "@/lib/validation";
import { isValidCnpj, normalizeCnpj } from "@/lib/br-forms";
import { hashToken, newToken } from "@/lib/tokens";
import { sendEmail } from "@/lib/notifications/channels";
import { env, integrations } from "@/lib/env";
import { mustData } from "@/lib/db-result";
import { confirmationKey, requestStatus, type LinkItem, type RequestedOption } from "@/lib/workshop-requested";
import { loadRequested } from "@/lib/workshop-requested-server";
import { usageUnit } from "@/lib/usage";
import type { FuelType, ServiceOrderStatus, VehicleType } from "@/lib/types";

type State = { error?: string; ok?: string; fieldErrors?: Record<string, string> } | undefined;
const uuid = z.uuid();
const optText = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));

// ---------- Cadastro e perfil da oficina ---------------------------------
const workshopSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome da oficina.").max(120),
  legal_name: optText(160),
  cnpj: z.string().transform(normalizeCnpj).refine((v) => v === "" || v.length === 14, "CNPJ deve ter 14 dígitos.").transform((v) => v || null),
  phone: optText(30),
  email: z.union([z.literal(""), z.email("E-mail inválido.")]).transform((v) => v || null),
  street: optText(160), number: optText(20), district: optText(80), city: optText(80),
  state: z.string().trim().toUpperCase().refine((v) => v === "" || /^[A-Z]{2}$/.test(v), "UF com 2 letras.").transform((v) => v || null),
  postal_code: optText(12),
  description: optText(2000),
  specialties: z.array(z.string().trim().min(1).max(60, "Cada especialidade pode ter até 60 letras.")).max(20, "Informe até 20 especialidades."),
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
  if (p.data.cnpj && !isValidCnpj(p.data.cnpj)) return { error: "CNPJ inválido. Confira os números." };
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
  // Cadastro antigo com número errado continua podendo mudar o resto.
  if (p.data.cnpj && p.data.cnpj !== w.workshop.cnpj && !isValidCnpj(p.data.cnpj)) return { error: "CNPJ inválido. Confira os números." };
  const { data, error } = await w.supabase.from("workshops").update(p.data).eq("id", w.workshop.id).select("status").maybeSingle<{ status: string }>();
  if (error) return { error: error.message.includes("workshops_cnpj_key") ? "Já existe oficina com este CNPJ." : dbErrorMessage(error.message) };
  revalidatePath("/app", "layout");
  // Nome, razão social ou CNPJ novos: o banco devolve a oficina para análise.
  if (w.workshop.status === "approved" && data?.status === "pending") {
    return { ok: "Dados salvos. Como o nome ou o CNPJ mudou, a oficina voltou para análise e fica fora da busca até a equipe aprovar." };
  }
  return { ok: "Dados da oficina salvos." };
}

const listField = (form: FormData, name: string) => String(form.get(name) ?? "").split(/[,\n]/).map((v) => v.trim()).filter(Boolean);

export async function saveCertifications(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  if (!canManageWorkshop(w.wsRole)) return { error: "Somente responsável ou gerente altera os dados da oficina." };
  const p = z.array(z.string().max(100, "Cada certificação pode ter até 100 letras.")).max(20, "Informe até 20 certificações.").safeParse(listField(form, "certifications"));
  if (!p.success) return { error: p.error.issues[0]?.message };
  const { error } = await w.supabase.from("workshops").update({ certifications: [...new Set(p.data)] }).eq("id", w.workshop.id);
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath("/app/oficina/perfil");
  return { ok: "Certificações salvas." };
}

export async function saveOpeningHours(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  if (!canManageWorkshop(w.wsRole)) return { error: "Somente responsável ou gerente altera os horários." };
  const read = readOpeningHours(form);
  if ("error" in read) return read;
  const bays = z.coerce.number().int().min(1).max(50).safeParse(form.get("bays"));
  if (!bays.success) return { error: "Informe de 1 a 50 atendimentos simultâneos." };
  const { error } = await w.supabase.from("workshops").update({ opening_hours: read.hours, bays: bays.data }).eq("id", w.workshop.id);
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath("/app/oficina/perfil");
  return { ok: "Horários salvos. Os clientes já veem as novas vagas." };
}

export async function saveLocation(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  if (!canManageWorkshop(w.wsRole)) return { error: "Somente responsável ou gerente altera a localização." };
  const lat = String(form.get("latitude") ?? "").trim().replace(",", ".");
  const lng = String(form.get("longitude") ?? "").trim().replace(",", ".");
  if ((lat === "") !== (lng === "")) return { error: "Preencha latitude e longitude, ou deixe as duas em branco." };
  const p = z.object({ latitude: z.coerce.number().min(-90).max(90), longitude: z.coerce.number().min(-180).max(180) }).safeParse({ latitude: lat || 0, longitude: lng || 0 });
  if (!p.success) return { error: "Coordenadas inválidas. Ex.: -23.55052 e -46.63331." };
  const { error } = await w.supabase.from("workshops").update(lat ? p.data : { latitude: null, longitude: null }).eq("id", w.workshop.id);
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath("/app/oficina/perfil");
  return { ok: lat ? "Localização salva." : "Localização removida." };
}

export async function addWorkshopPhotos(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  if (!canManageWorkshop(w.wsRole)) return { error: "Somente responsável ou gerente altera as fotos." };
  const up = await receiveUploads(form);
  if (up.error) return { error: up.error };
  const files = pickedFiles(form, "photos");
  if (!files.length) return { error: "Escolha ao menos uma foto." };
  const invalid = await validateFiles(files, { max: 6, imagesOnly: true });
  if (invalid) return { error: invalid };
  let added = 0;
  for (const file of files) {
    const path = await uploadWorkshopFile(w.supabase, "gallery", w.workshop.id, file);
    if (!path) break;
    const { error } = await w.supabase.from("workshop_photos").insert({ workshop_id: w.workshop.id, path, created_by: w.user.id });
    if (error) {
      await w.supabase.storage.from(WORKSHOP_BUCKET).remove([path]);
      revalidatePath("/app/oficina/perfil");
      return { error: `${added ? added === 1 ? "1 foto enviada. " : `${added} fotos enviadas. ` : ""}${dbErrorMessage(error.message)}` };
    }
    added++;
  }
  revalidatePath("/app/oficina/perfil");
  if (added < files.length) return { error: `${added} de ${files.length} fotos enviadas. Tente as restantes de novo.` };
  return { ok: added === 1 ? "Foto adicionada." : `${added} fotos adicionadas.` };
}

export async function removeWorkshopPhoto(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  const id = uuid.safeParse(form.get("id"));
  if (!id.success || !canManageWorkshop(w.wsRole)) return { error: "Só responsável ou gerente exclui fotos." };
  const { data, error } = await w.supabase.from("workshop_photos").delete().eq("id", id.data).eq("workshop_id", w.workshop.id).select("path").maybeSingle();
  if (error) return { error: "Não foi possível excluir a foto. Tente de novo." };
  if (data) await w.supabase.storage.from(WORKSHOP_BUCKET).remove([data.path as string]);
  revalidatePath("/app/oficina/perfil");
  return undefined;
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
/** Ninguém entra na equipe sem aceitar: o convite vai por e-mail (ou link) e só vale para o e-mail convidado. */
export async function inviteEmployee(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  const p = z.object({ email: z.email("E-mail inválido."), role: z.enum(["manager", "mechanic", "attendant"]) })
    .safeParse({ email: String(form.get("email") ?? "").trim().toLowerCase(), role: form.get("role") });
  if (!p.success) return { error: p.error.issues[0]?.message };
  const token = newToken();
  const { error } = await w.supabase.rpc("invite_workshop_employee", { p_ws: w.workshop.id, p_email: p.data.email, p_role: p.data.role, p_token_hash: hashToken(token) });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath("/app/oficina/equipe");
  const link = `${env.appUrl}/convite/oficina/${token}`;
  if (integrations.email) {
    const r = await sendEmail(p.data.email, `Convite para a equipe da ${w.workshop.name} no EasyCARe`,
      `${w.profile?.full_name ?? "O responsável"} convidou você para a equipe da oficina "${w.workshop.name}" no EasyCARe como ${WORKSHOP_ROLE_LABEL[p.data.role]}.\n\nO convite vale por 7 dias.`, link);
    if (r.status === "sent") return { ok: `Convite enviado para ${p.data.email}.` };
    return { ok: `Convite criado, mas o e-mail não saiu. Envie este link para a pessoa (vale 7 dias e só funciona com o e-mail convidado): ${link}` };
  }
  return { ok: `Convite criado. O envio de e-mail não está configurado: envie este link para a pessoa (vale 7 dias e só funciona com o e-mail convidado): ${link}` };
}

export async function revokeEmployeeInvite(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  const id = uuid.safeParse(form.get("id"));
  if (!id.success || w.wsRole !== "owner") return { error: "Só o responsável pela oficina cancela convites." };
  const { error } = await w.supabase.from("workshop_invitations").delete().eq("id", id.data).eq("workshop_id", w.workshop.id).is("accepted_at", null);
  if (error) return { error: "Não foi possível cancelar o convite. Ele continua valendo. Tente de novo." };
  revalidatePath("/app/oficina/equipe");
  return undefined;
}

/** O erro volta como código, nunca como texto na URL. */
export async function acceptWorkshopInvite(token: string) {
  const ctx = await getContext();
  const { data, error } = await ctx.supabase.rpc("accept_workshop_invitation", { p_token_hash: hashToken(token) });
  if (error || typeof data !== "string") {
    const code = error?.message.match(/^INVITE_(NOT_FOUND|USED|EXPIRED|EMAIL_MISMATCH)/)?.[1].toLowerCase() ?? "falha";
    redirect(`/convite/oficina/${encodeURIComponent(token)}?erro=${code}`);
  }
  (await cookies()).set(ACTIVE_WS_COOKIE, data, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
  revalidatePath("/app", "layout");
  redirect("/app/oficina");
}

export async function setEmployee(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  if (w.wsRole !== "owner") return { error: "Só o responsável pela oficina altera a equipe." };
  const p = z.object({ user_id: z.uuid(), role: z.enum(["manager", "mechanic", "attendant"]).optional(), active: z.enum(["0", "1"]).optional() })
    .safeParse({ user_id: form.get("user_id"), role: form.get("role") ?? undefined, active: form.get("active") ?? undefined });
  if (!p.success || (!p.data.role && !p.data.active)) return { error: "Dados inválidos. Atualize a página e tente de novo." };
  const { data, error } = await w.supabase.from("workshop_employees")
    .update({ ...(p.data.role && { role: p.data.role }), ...(p.data.active && { is_active: p.data.active === "1" }) })
    .eq("workshop_id", w.workshop.id).eq("user_id", p.data.user_id).neq("role", "owner").select("user_id");
  if (error || !data.length) return { error: "Não foi possível salvar. Atualize a página e tente de novo." };
  revalidatePath("/app/oficina/equipe");
  return { ok: p.data.role ? "Função atualizada." : p.data.active === "1" ? "Pessoa reativada." : "Pessoa desativada." };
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
  }).safeParse({
    id: form.get("id") ?? "", name: form.get("name"), description: form.get("description") ?? "",
    catalog_id: form.get("catalog_id") ?? "",
  });
  if (!p.success) return { error: p.error.issues[0]?.message };
  const price = parseMoney(form.get("price_from"));
  const duration = parseWhole(form.get("duration_minutes"), { max: 10_000, invalid: "Duração inválida. Informe os minutos, como 90." });
  const bad = numberErrors({ price_from: price, duration_minutes: duration });
  if (bad) return bad;
  const row = {
    workshop_id: w.workshop.id, name: p.data.name, description: p.data.description, catalog_id: p.data.catalog_id,
    duration_minutes: duration.value || null, price_from_cents: price.value,
  };
  const { error } = p.data.id
    ? await w.supabase.from("workshop_services").update(row).eq("id", p.data.id).eq("workshop_id", w.workshop.id)
    : await w.supabase.from("workshop_services").insert(row);
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath("/app/oficina/servicos");
  return { ok: "Serviço salvo." };
}

export async function toggleService(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) return { error: "Serviço inválido." };
  if (!canManageWorkshop(w.wsRole)) return { error: "Só o dono ou o gerente da oficina muda os serviços." };
  const { data, error } = await w.supabase.from("workshop_services").update({ is_active: form.get("active") === "1" }).eq("id", id.data).eq("workshop_id", w.workshop.id).select("id");
  if (error) return { error: dbErrorMessage(error.message) };
  if (data.length === 0) return { error: "Este serviço não existe mais. Atualize a página." };
  revalidatePath("/app/oficina/servicos");
  return undefined;
}

// ---------- Agenda -----------------------------------------------------------
/**
 * `propose` e `cancel` valem também enquanto o cliente não respondeu à proposta (`reschedule_proposed`): propor de novo
 * libera a vaga antiga. Cancelar exige `note` (motivo). Horário fora do expediente é aceito, e o `ok` avisa.
 */
export async function respondAppointment(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  const p = z.object({ id: z.uuid(), action: z.enum(["confirm", "decline", "propose", "no_show", "cancel"]), note: optText(1000) })
    .safeParse({ id: form.get("id"), action: form.get("action"), note: form.get("note") ?? "" });
  if (!p.success) return { error: "Ação inválida." };
  if (p.data.action === "cancel" && (p.data.note ?? "").length < 5) {
    return { error: "Escreva o motivo do cancelamento (mínimo 5 letras).", fieldErrors: { note: "O cliente recebe este motivo." } };
  }
  const { data: before, error: readError } = await w.supabase.from("appointments").select("status, confirmed_start, duration_minutes")
    .eq("id", p.data.id).eq("workshop_id", w.workshop.id).maybeSingle<{ status: string; confirmed_start: string | null; duration_minutes: number }>();
  if (readError) return { error: "Não foi possível abrir o agendamento. Nada foi alterado. Tente de novo." };
  if (!before) return { error: "Agendamento não encontrado." };
  const again = p.data.action === "propose" && before.status === "reschedule_proposed";
  let warning: string | null = null;
  const patch: Record<string, string | null> = { response_note: p.data.note };
  if (p.data.action === "confirm") patch.status = "confirmed";
  if (p.data.action === "decline") patch.status = "declined";
  if (p.data.action === "no_show") patch.status = "no_show";
  if (p.data.action === "cancel") patch.status = "canceled";
  if (p.data.action === "propose") {
    const iso = brasiliaLocalToIso(String(form.get("proposed_start") ?? ""));
    if (!iso) return { error: "Informe a data e hora da proposta.", fieldErrors: { proposed_start: "Informe a data e a hora." } };
    if (again && Date.parse(iso) === Date.parse(before.confirmed_start ?? "")) return { error: "Este já é o horário proposto. Escolha outro." };
    warning = proposalHoursWarning(w.workshop.opening_hours, isoToBrasiliaLocal(iso), before.duration_minutes);
    patch.status = "reschedule_proposed";
    patch.confirmed_start = iso;
  }
  const { data, error } = await w.supabase.from("appointments").update(patch).eq("id", p.data.id).eq("workshop_id", w.workshop.id)
    .select("requested_by, org_id, vehicle_id, status, confirmed_start, booked_by_workshop").single();
  if (error) return { error: dbErrorMessage(error.message) };
  const msg: Record<string, string> = {
    confirmed: `${w.workshop.name} confirmou seu agendamento para ${formatDateTime(data.confirmed_start)}.`,
    declined: `${w.workshop.name} não pôde aceitar seu agendamento.${p.data.note ? ` Motivo: ${p.data.note}` : ""}`,
    reschedule_proposed: `${w.workshop.name} ${again ? `mudou a proposta de ${formatDateTime(before.confirmed_start)} para` : "propôs um novo horário:"} ${formatDateTime(data.confirmed_start)}. Aceite ou cancele no app.${p.data.note ? ` Observação: ${p.data.note}` : ""}`,
    canceled: `${w.workshop.name} cancelou o agendamento.${p.data.note ? ` Motivo: ${p.data.note}` : ""}`,
    no_show: `${w.workshop.name} registrou que o veículo não compareceu ao agendamento.`,
  };
  // Horário marcado pela oficina: quem pediu foi a própria equipe, e o cliente não usa o app.
  if (!data.booked_by_workshop) await notifyUsers([data.requested_by], { kind: "appointment", title: "Agendamento atualizado", body: msg[data.status] ?? "Seu agendamento foi atualizado.", link: "/app/agendamentos", orgId: data.org_id, vehicleId: data.vehicle_id });
  revalidatePath("/app/oficina/agenda");
  revalidatePath("/app/oficina/solicitacoes");
  const done = again ? "Novo horário proposto. O horário anterior foi liberado e o cliente foi avisado." : data.booked_by_workshop ? "Agendamento atualizado. Este cliente não usa o app: avise por telefone." : "Agendamento atualizado.";
  return { ok: warning ? `${done} Atenção: ${warning}` : done };
}

// ---------- Ordens de serviço -------------------------------------------------
export async function openServiceOrder(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  const p = z.object({
    vehicle_id: z.uuid("Escolha o veículo."),
    appointment_id: z.union([z.literal(""), z.uuid()]).transform((v) => v || null),
    requested: optText(2000),
  }).safeParse({ vehicle_id: form.get("vehicle_id"), appointment_id: form.get("appointment_id") ?? "", requested: form.get("requested") ?? "" });
  if (!p.success) return { error: p.error.issues[0]?.message };
  const { data: veh } = await w.supabase.from("vehicles").select("vehicle_type").eq("id", p.data.vehicle_id).maybeSingle();
  const type = (veh?.vehicle_type ?? "other") as VehicleType;
  const entryKm = parseUsage(form.get("entry_km"), usageUnit(type));
  const bad = numberErrors({ entry_km: entryKm });
  if (bad) return bad;
  const { data, error } = await w.supabase.rpc("open_service_order", {
    p_ws: w.workshop.id, p_vehicle: p.data.vehicle_id, p_appointment: p.data.appointment_id, p_entry_km: entryKm.value, p_requested: p.data.requested,
  });
  if (error || typeof data !== "string") return { error: dbErrorMessage(error?.message, { type }) };
  const { data: v } = await w.supabase.from("vehicles").select("org_id").eq("id", p.data.vehicle_id).single();
  if (v) await notifyUsers(await orgDecisionMakers(v.org_id), { kind: "service_order", title: "Veículo recebido na oficina", body: `${w.workshop.name} abriu uma ordem de serviço para o seu veículo.`, link: `/app/agendamentos/os/${data}`, orgId: v.org_id, vehicleId: p.data.vehicle_id });
  redirect(`/app/oficina/os/${data}`);
}

async function loadSo(id: string) {
  const w = await requireWorkshop();
  const { data } = await w.supabase.from("service_orders").select("id, number, status, vehicle_id, workshop_id, appointment_id, vehicles(org_id, vehicle_type, fuel)").eq("id", id).eq("workshop_id", w.workshop.id).maybeSingle();
  const so = data as unknown as { id: string; number: number; status: ServiceOrderStatus; vehicle_id: string; appointment_id: string | null; vehicles: { org_id: string; vehicle_type: VehicleType; fuel: FuelType | null } | null } | null;
  return { w, so, type: so?.vehicles?.vehicle_type ?? "other" as VehicleType };
}

export async function updateSoDetails(_: State, form: FormData): Promise<State> {
  const { w, so } = await loadSo(String(form.get("id")));
  if (!so) return { error: "OS não encontrada." };
  const est = String(form.get("estimated_completion") ?? "");
  const tech = String(form.get("technician_id") ?? "");
  const discount = parseMoney(form.get("discount"));
  const bad = numberErrors({ discount });
  if (bad) return bad;
  const patch = {
    diagnosis: String(form.get("diagnosis") ?? "").trim() || null,
    recommended_services: String(form.get("recommended_services") ?? "").trim() || null,
    estimated_completion: est ? brasiliaLocalToIso(est) : null,
    technician_id: uuid.safeParse(tech).success ? tech : null,
    discount_cents: discount.value ?? 0,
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
    requested_service_id: z.union([z.literal(""), z.uuid()]).transform((v) => v || null),
    part_brand: optText(80), part_reference: optText(80),
  }).safeParse({
    kind: form.get("kind"), description: form.get("description"), catalog_id: form.get("catalog_id") ?? "",
    requested_service_id: /^s:(.+)$/.exec(String(form.get("requested_key") ?? ""))?.[1] ?? "",
    part_brand: form.get("part_brand") ?? "", part_reference: form.get("part_reference") ?? "",
  });
  if (!p.success) return { error: p.error.issues[0]?.message };
  const quantity = parseQuantity(form.get("quantity"), { max: 100_000 });
  const price = parseMoney(form.get("unit_price"), { required: "Informe o valor. Use 0 se não houver cobrança." });
  const bad = numberErrors({ quantity, unit_price: price });
  if (bad) return bad;
  const { error } = await w.supabase.from("service_order_items").insert({
    service_order_id: so.id, ...p.data, quantity: quantity.value ?? 1, unit_price_cents: price.value,
  });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath(`/app/oficina/os/${so.id}`);
  return { ok: "Item adicionado. Ele fica pendente até o cliente aprovar." };
}

export async function removeSoItem(_: State, form: FormData): Promise<State> {
  const { w, so } = await loadSo(String(form.get("id")));
  const item = uuid.safeParse(form.get("item_id"));
  if (!so || !item.success) return { error: "Item não encontrado." };
  const { data, error } = await w.supabase.from("service_order_items").delete().eq("id", item.data).eq("service_order_id", so.id).select("id");
  if (error) return { error: dbErrorMessage(error.message) };
  if (data.length === 0) return { error: "Este item não está mais no orçamento. Atualize a página." };
  revalidatePath(`/app/oficina/os/${so.id}`);
  return undefined;
}

export async function saveChecklist(_: State, form: FormData): Promise<State> {
  const { w, so, type } = await loadSo(String(form.get("id")));
  if (!so) return { error: "OS não encontrada." };
  const kind = z.enum(["check_in", "check_out"]).safeParse(form.get("kind"));
  if (!kind.success) return { error: "Tipo de checklist inválido." };
  const km = parseUsage(form.get("km"), usageUnit(type));
  const fuel = parseWhole(form.get("fuel_level"), { max: 100, invalid: "Informe o combustível de 0 a 100." });
  const bad = numberErrors({ km, fuel_level: fuel });
  if (bad) return bad;
  const slots = workshopChecklist(type, so.vehicles?.fuel ?? null).flatMap(({ section, items }) => items.map((label, idx) => ({ section, label, key: `${section}::${idx}` })));
  const up = await receiveUploads(form);
  if (up.error) return { error: up.error };
  const itemPhotos = new Map(slots.flatMap((i) => { const [f] = pickedFiles(form, `p:${i.key}`); return f ? [[i.key, f] as const] : []; }));
  const general = pickedFiles(form, "photos");
  const invalid = await validateFiles([...itemPhotos.values(), ...general], { max: slots.length + 8, imagesOnly: true });
  if (invalid) return { error: invalid };
  const header = {
    service_order_id: so.id, kind: kind.data, performed_by: w.user.id, performed_at: new Date().toISOString(),
    km: km.value, fuel_level: fuel.value,
    notes: String(form.get("notes") ?? "").trim() || null,
  };
  const { data: existing } = await w.supabase.from("checklists").select("id").eq("service_order_id", so.id).eq("kind", kind.data).maybeSingle();
  let checklistId = existing?.id as string | undefined;
  // Fotos já guardadas continuam no item quando o checklist é editado.
  const kept = new Map<string, string>();
  if (checklistId) {
    const { data: prev } = await w.supabase.from("checklist_items").select("section, label, photo_path").eq("checklist_id", checklistId);
    for (const i of (prev ?? []) as { section: string; label: string; photo_path: string | null }[]) if (i.photo_path) kept.set(`${i.section}|${i.label}`, i.photo_path);
  }
  if (checklistId) {
    const { error } = await w.supabase.from("checklists").update(header).eq("id", checklistId);
    if (error) { await up.keep(); return { error: dbErrorMessage(error.message, { type }) }; }
    const { error: delErr } = await w.supabase.from("checklist_items").delete().eq("checklist_id", checklistId);
    if (delErr) { await up.keep(); return { error: dbErrorMessage(delErr.message) }; }
  } else {
    const { data, error } = await w.supabase.from("checklists").insert(header).select("id").single();
    if (error) { await up.keep(); return { error: dbErrorMessage(error.message, { type }) }; }
    checklistId = data.id as string;
  }
  let lost = 0;
  const uploaded = new Map(await Promise.all([...itemPhotos].map(async ([key, file]) => {
    const path = await uploadWorkshopFile(w.supabase, "checklist", so.id, file);
    if (!path) lost++;
    return [key, path] as const;
  })));
  const items = slots.map(({ section, label, key }) => {
    const status = String(form.get(`s:${key}`) ?? "ok");
    return {
      checklist_id: checklistId, section, label, status: ["ok", "attention", "damaged", "na"].includes(status) ? status : "ok",
      note: String(form.get(`n:${key}`) ?? "").trim().slice(0, 300) || null, photo_path: uploaded.get(key) ?? kept.get(`${section}|${label}`) ?? null,
    };
  });
  const { error: itemsErr } = await w.supabase.from("checklist_items").insert(items);
  if (itemsErr) return { error: dbErrorMessage(itemsErr.message) };
  let photoErr: string | null = null;
  for (const file of general) {
    const path = await uploadWorkshopFile(w.supabase, "checklist", so.id, file);
    const { error } = path ? await w.supabase.from("checklist_photos").insert({ checklist_id: checklistId, path, created_by: w.user.id }) : { error: null };
    if (!path) lost++;
    if (error) { photoErr = dbErrorMessage(error.message, { type }); break; }
  }
  if (so.vehicles) await notifyUsers(await orgDecisionMakers(so.vehicles.org_id), { kind: "service_order", title: `Checklist da OS ${so.number}`, body: "A oficina registrou um checklist do seu veículo. Confira e confirme no app.", link: `/app/agendamentos/os/${so.id}`, orgId: so.vehicles.org_id, vehicleId: so.vehicle_id });
  revalidatePath(`/app/oficina/os/${so.id}`);
  if (photoErr || lost) return { error: `Checklist salvo, mas ${photoErr ? `faltaram fotos: ${photoErr}` : `${lost === 1 ? "1 foto não foi enviada" : `${lost} fotos não foram enviadas`}. Edite e tente de novo.`}` };
  return { ok: "Checklist salvo. Quem usa o app pode conferir e confirmar." };
}

export async function addWarranty(_: State, form: FormData): Promise<State> {
  const { w, so, type } = await loadSo(String(form.get("id")));
  if (!so) return { error: "OS não encontrada." };
  const p = z.object({
    part_name: z.string().trim().min(2, "Informe a peça ou serviço.").max(160),
    manufacturer: optText(80), reference: optText(80), lot_number: optText(80),
    installed_at: z.iso.date("Data de instalação inválida."),
    warranty_until: z.union([z.literal(""), z.iso.date()]).transform((v) => v || null),
    conditions: optText(1000),
    service_order_item_id: z.union([z.literal(""), z.uuid()]).transform((v) => v || null),
  }).safeParse({
    part_name: form.get("part_name"), manufacturer: form.get("manufacturer") ?? "", reference: form.get("reference") ?? "",
    lot_number: form.get("lot_number") ?? "", installed_at: form.get("installed_at"), warranty_until: form.get("warranty_until") ?? "",
    conditions: form.get("conditions") ?? "",
    service_order_item_id: form.get("service_order_item_id") ?? "",
  });
  if (!p.success) return { error: p.error.issues[0]?.message };
  const kmLimit = parseUsage(form.get("km_limit"), usageUnit(type), { min: 1 });
  const bad = numberErrors({ km_limit: kmLimit });
  if (bad) return bad;
  if (!p.data.warranty_until && !kmLimit.value) return { error: usageUnit(type) === "h" ? "Informe a validade (data) ou o limite de horas de motor da garantia." : "Informe a validade (data) ou o limite de km da garantia." };
  const up = await receiveUploads(form);
  if (up.error) return { error: up.error };
  const invoice = pickedFiles(form, "invoice");
  const photo = pickedFiles(form, "photo");
  const invalid = await validateFiles(invoice, { max: 1 }) ?? await validateFiles(photo, { max: 1, imagesOnly: true });
  if (invalid) return { error: invalid };
  const { data: created, error } = await w.supabase.from("warranties")
    .insert({ ...p.data, km_limit: kmLimit.value, service_order_id: so.id, vehicle_id: so.vehicle_id, workshop_id: w.workshop.id, created_by: w.user.id }).select("id").single();
  if (error) await up.keep();
  if (error) return { error: error.message.includes("warranty_until") ? "A validade não pode ser anterior à instalação." : dbErrorMessage(error.message) };
  const problem = await storeWarrantyFiles(created.id as string, [...invoice.map((f) => ["invoice", f] as const), ...photo.map((f) => ["photo", f] as const)]);
  if (so.vehicles) await notifyUsers(await orgDecisionMakers(so.vehicles.org_id), { kind: "service_order", title: `Garantia registrada na OS ${so.number}`, body: `${p.data.part_name}${p.data.warranty_until ? `, válida até ${formatDate(p.data.warranty_until)}` : ""}.`, link: `/app/agendamentos/os/${so.id}`, orgId: so.vehicles.org_id, vehicleId: so.vehicle_id });
  revalidatePath(`/app/oficina/os/${so.id}`);
  if (problem) return { ok: `Garantia registrada, mas o arquivo não foi enviado: ${problem} Anexe de novo em Garantias.` };
  return { ok: "Garantia registrada no veículo." };
}

async function storeWarrantyFiles(warrantyId: string, files: (readonly ["invoice" | "photo", File])[]): Promise<string | null> {
  const w = await requireWorkshop();
  for (const [kind, file] of files) {
    const path = await uploadWorkshopFile(w.supabase, "warranty", warrantyId, file);
    if (!path) return "falha no envio.";
    const { error } = await w.supabase.from("warranty_files").insert({ warranty_id: warrantyId, kind, path, name: file.name.slice(-160), created_by: w.user.id });
    if (error) return dbErrorMessage(error.message);
  }
  return null;
}

/** Nota fiscal ou foto da peça em uma garantia já registrada. */
export async function attachWarrantyFile(_: State, form: FormData): Promise<State> {
  await requireWorkshop();
  const p = z.object({ id: z.uuid(), kind: z.enum(["invoice", "photo"]) }).safeParse({ id: form.get("id"), kind: form.get("kind") });
  if (!p.success) return { error: "Garantia inválida." };
  const up = await receiveUploads(form);
  if (up.error) return { error: up.error };
  const files = pickedFiles(form, "file");
  if (!files.length) return { error: "Escolha o arquivo." };
  const invalid = await validateFiles(files, { max: 1, imagesOnly: p.data.kind === "photo" });
  if (invalid) return { error: invalid };
  const problem = await storeWarrantyFiles(p.data.id, files.map((f) => [p.data.kind, f] as const));
  if (problem) return { error: problem };
  revalidatePath("/app/oficina/garantias");
  return { ok: "Arquivo anexado." };
}

export async function deliverServiceOrder(_: State, form: FormData): Promise<State> {
  const { w, so, type } = await loadSo(String(form.get("id")));
  if (!so) return { error: "OS não encontrada." };
  const km = parseUsage(form.get("exit_km"), usageUnit(type), { min: 1, required: `Informe ${usageUnit(type) === "h" ? "as horas de motor" : "a quilometragem"} de saída.` });
  const bad = numberErrors({ exit_km: km });
  if (bad) return bad;
  const catalogIds = form.getAll("catalog_ids").map(String).filter((v) => uuid.safeParse(v).success);
  // O que o cliente pediu e não vai reiniciar no plano precisa ser confirmado. O banco exige o mesmo; aqui a mensagem diz quais são.
  let missing: RequestedOption[];
  try {
    const [requested, itemsRes] = await Promise.all([loadRequested(w.supabase, w.workshop.id, so.appointment_id),
      w.supabase.from("service_order_items").select("catalog_id, approval_status, requested_service_id, requested_catalog_id").eq("service_order_id", so.id)]);
    const items = mustData(itemsRes, "itens da OS") as LinkItem[];
    missing = requested.filter((o) => requestStatus(o, items, catalogIds) === "missing");
  } catch {
    return { error: "Não foi possível conferir os pedidos do cliente. O veículo não foi entregue. Tente de novo." };
  }
  if (missing.length > 0 && form.get("confirm_unlinked") !== confirmationKey(missing)) {
    revalidatePath(`/app/oficina/os/${so.id}`);
    return { error: `Pedido do cliente sem vínculo com o plano: ${missing.map((o) => o.label).join(", ")}. Marque o que foi feito ou confirme a entrega assim.` };
  }
  const { error } = await w.supabase.rpc("deliver_service_order", { p_so: so.id, p_exit_km: km.value, p_catalog_ids: catalogIds, p_confirm_unlinked: missing.map((o) => o.key) });
  if (error?.message.includes("UNLINKED_REQUESTS")) revalidatePath(`/app/oficina/os/${so.id}`);
  if (error) return { error: dbErrorMessage(error.message, { type }) };
  await safeRecompute(so.vehicle_id);
  if (so.vehicles) await notifyUsers(await orgDecisionMakers(so.vehicles.org_id), { kind: "service_order", title: `OS ${so.number} entregue`, body: `O serviço foi registrado no histórico do seu veículo. Conte como foi o atendimento de ${w.workshop.name}.`, link: `/app/agendamentos/os/${so.id}`, orgId: so.vehicles.org_id, vehicleId: so.vehicle_id });
  revalidatePath(`/app/oficina/os/${so.id}`);
  return { ok: "Veículo entregue e serviço registrado no histórico do cliente." };
}
