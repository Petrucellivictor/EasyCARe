"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canLog, canManage, getContext } from "@/lib/auth";
import { dbErrorMessage } from "@/lib/validation";
import { brasiliaLocalToIso, formatDateTime, vehicleLabel } from "@/lib/format";
import { notifyUsers, workshopStaff } from "@/lib/notifications/inapp";
import { receiveUploads } from "@/lib/uploads";
import { pickedFiles, uploadWorkshopFile, validateFiles } from "@/lib/workshop-files";
import type { Slot } from "@/lib/workshop-hours";

type State = { error?: string; ok?: string; fieldErrors?: Record<string, string> } | undefined;
const GRANT_DAYS = 90;

/** Horários com vaga (calculados no banco) a partir de um dia, para duas semanas. */
export async function loadSlots(workshopId: string, from: string, services: string[]): Promise<{ slots?: Slot[]; error?: string }> {
  const p = z.object({ ws: z.uuid(), from: z.iso.date(), services: z.array(z.uuid()).max(20) }).safeParse({ ws: workshopId, from, services });
  if (!p.success) return { error: "Data inválida." };
  const ctx = await getContext();
  const { data, error } = await ctx.supabase.rpc("workshop_slots", { p_ws: p.data.ws, p_from: p.data.from, p_days: 14, p_services: p.data.services });
  if (error) return { error: "Não foi possível buscar os horários." };
  return { slots: (data ?? []) as Slot[] };
}

export async function requestAppointment(_: State, form: FormData): Promise<State> {
  const ctx = await getContext();
  if (!canManage(ctx.role)) return { error: "Somente titular, administrador ou gestor da conta pode agendar e autorizar oficinas." };
  const p = z.object({
    workshop_id: z.uuid(),
    vehicle_id: z.uuid("Escolha o veículo."),
    catalog_ids: z.array(z.uuid()).max(30),
    service_ids: z.array(z.uuid()).max(20),
    slot: z.union([z.literal(""), z.iso.datetime({ offset: true })]),
    description: z.string().trim().max(2000).transform((v) => v || null),
    contact_name: z.string().trim().min(2, "Informe seu nome.").max(120),
    contact_phone: z.string().trim().max(30).transform((v) => v || null),
    scope: z.enum(["basic", "history"]),
  }).safeParse({
    workshop_id: form.get("workshop_id"), vehicle_id: form.get("vehicle_id"), catalog_ids: form.getAll("catalog_ids").map(String),
    service_ids: form.getAll("service_ids").map(String), slot: String(form.get("slot") ?? ""),
    description: String(form.get("description") ?? ""), contact_name: String(form.get("contact_name") ?? ""),
    contact_phone: String(form.get("contact_phone") ?? ""), scope: form.get("share_history") ? "history" : "basic",
  });
  const timeField = form.has("slot") ? "slot" : "requested_start";
  const start = String(form.get("slot") ?? "") || brasiliaLocalToIso(String(form.get("requested_start") ?? ""));
  if (!p.success || !start) {
    const fieldErrors: Record<string, string> = start ? {} : { [timeField]: "Escolha o dia e o horário." };
    for (const i of p.error?.issues ?? []) fieldErrors[String(i.path[0])] ??= i.message;
    return { error: `Pedido não enviado. ${Object.keys(fieldErrors).length === 1 ? "Revise o campo destacado." : "Revise os campos destacados."}`, fieldErrors };
  }
  const d = p.data;
  const { data: v } = await ctx.supabase.from("vehicles").select("id, org_id, make_name, model_name, model_year").eq("id", d.vehicle_id).eq("org_id", ctx.org.id).maybeSingle();
  if (!v) return { error: "Veículo não encontrado nesta conta." };
  const up = await receiveUploads(form);
  if (up.error) return { error: up.error };
  const photos = pickedFiles(form, "photos");
  const invalid = await validateFiles(photos, { max: 5, imagesOnly: true });
  if (invalid) return { error: invalid };

  // Serviço ligado ao plano preventivo já marca o item correspondente do plano.
  const { data: svc } = d.service_ids.length
    ? await ctx.supabase.from("workshop_services").select("catalog_id").in("id", d.service_ids).eq("workshop_id", d.workshop_id)
    : { data: [] };
  const catalogIds = [...new Set([...d.catalog_ids, ...((svc ?? []) as { catalog_id: string | null }[]).flatMap((x) => (x.catalog_id ? [x.catalog_id] : []))])];

  const { data: appt, error } = await ctx.supabase.from("appointments").insert({
    vehicle_id: d.vehicle_id, org_id: ctx.org.id, workshop_id: d.workshop_id, requested_by: ctx.user.id, requested_start: start,
    catalog_ids: catalogIds, service_ids: d.service_ids, description: d.description, contact_name: d.contact_name, contact_phone: d.contact_phone,
  }).select("id").single();
  if (error) { await up.keep(); return { error: dbErrorMessage(error.message) }; }

  // autorização de acesso ao veículo para a oficina (revogável a qualquer momento)
  const now = new Date();
  const { data: existing } = await ctx.supabase.from("vehicle_access_grants").select("id, scope, expires_at")
    .eq("vehicle_id", d.vehicle_id).eq("workshop_id", d.workshop_id).is("revoked_at", null).or(`expires_at.is.null,expires_at.gt.${now.toISOString()}`);
  // Autorização antiga perto de vencer não cobre o atendimento novo.
  const needed = Date.parse(start) + 30 * 86400_000;
  const covers = (existing ?? []).some((g: { scope: string; expires_at: string | null }) =>
    (g.scope === d.scope || g.scope === "documents" || d.scope === "basic") && (!g.expires_at || Date.parse(g.expires_at) >= needed));
  if (!covers) {
    const { error: gErr } = await ctx.supabase.from("vehicle_access_grants").insert({
      vehicle_id: d.vehicle_id, workshop_id: d.workshop_id, scope: d.scope, appointment_id: appt.id, granted_by: ctx.user.id,
      expires_at: new Date(now.getTime() + GRANT_DAYS * 86400_000).toISOString(),
    });
    if (gErr) console.warn("[easycare] autorização não criada:", gErr.message);
  }

  let lost = 0;
  for (const file of photos) {
    const path = await uploadWorkshopFile(ctx.supabase, "appointment", appt.id as string, file);
    const { error: phErr } = path ? await ctx.supabase.from("appointment_photos").insert({ appointment_id: appt.id, path, created_by: ctx.user.id }) : { error: true };
    if (phErr) lost++;
  }

  await notifyUsers(await workshopStaff(d.workshop_id), {
    kind: "appointment", title: "Novo pedido de agendamento",
    body: `${d.contact_name} pediu horário para ${vehicleLabel(v)} em ${formatDateTime(start)}.`, link: "/app/oficina/agenda",
  });
  revalidatePath("/app/agendamentos");
  redirect(`/app/agendamentos?pedido=1${lost ? `&fotos=${lost}` : ""}`);
}

export async function updateMyAppointment(form: FormData) {
  const ctx = await getContext();
  const id = z.uuid().safeParse(form.get("id"));
  const action = form.get("action");
  if (!id.success || (action !== "cancel" && action !== "accept")) return;
  if (!canLog(ctx.role)) redirect("/app/agendamentos?erro=veiculo");
  let change = ctx.supabase.from("appointments").update({ status: action === "cancel" ? "canceled" : "confirmed" }).eq("id", id.data).eq("org_id", ctx.org.id);
  // A oficina pode ter trocado a proposta com esta página aberta: só vale o aceite do horário que estava na tela.
  if (action === "accept") {
    const seen = z.iso.datetime({ offset: true }).safeParse(form.get("seen_start"));
    if (!seen.success) redirect("/app/agendamentos?erro=1");
    change = change.eq("confirmed_start", seen.data);
  }
  const { data, error } = await change.select("workshop_id, contact_name, confirmed_start").maybeSingle();
  if (error) redirect(`/app/agendamentos?erro=${/VEHICLE_NOT_ASSIGNED|READ_ONLY_ROLE/.test(error.message) ? "veiculo" : "1"}`);
  if (!data && action === "accept") redirect("/app/agendamentos?erro=horario");
  if (data) {
    await notifyUsers(await workshopStaff(data.workshop_id), {
      kind: "appointment", title: action === "cancel" ? "Agendamento cancelado pelo cliente" : "Cliente aceitou o novo horário",
      body: `${data.contact_name ?? "Cliente"}${action === "accept" ? ` confirmou ${formatDateTime(data.confirmed_start)}` : " cancelou o agendamento"}.`, link: "/app/oficina/agenda",
    });
  }
  revalidatePath("/app/agendamentos");
}

/** Cancelar não tem volta: a tela pergunta antes (ConfirmForm). */
export async function cancelMyAppointment(_: State, form: FormData): Promise<State> {
  form.set("action", "cancel");
  await updateMyAppointment(form);
  return undefined;
}

export async function revokeGrant(_: State, form: FormData): Promise<State> {
  const ctx = await getContext();
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success || !canManage(ctx.role)) return { error: "Só titular, administrador ou gestor revoga o acesso." };
  const { error } = await ctx.supabase.from("vehicle_access_grants").update({ revoked_at: new Date().toISOString() }).eq("id", id.data).is("revoked_at", null);
  if (error) return { error: "Não foi possível revogar. A oficina continua com acesso. Tente de novo." };
  revalidatePath("/app/agendamentos");
  return undefined;
}

async function soForCustomer(id: string) {
  const ctx = await getContext();
  const { data } = await ctx.supabase.from("service_orders").select("id, number, workshop_id, vehicle_id, vehicles!inner(org_id)").eq("id", id).maybeSingle();
  const so = data as unknown as { id: string; number: number; workshop_id: string; vehicle_id: string; vehicles: { org_id: string } } | null;
  return { ctx, so };
}

export async function decideQuote(_: State, form: FormData): Promise<State> {
  const { ctx, so } = await soForCustomer(String(form.get("so")));
  if (!so) return { error: "OS não encontrada." };
  const decision = z.enum(["approve", "reject", "clarify"]).safeParse(form.get("decision"));
  if (!decision.success) return { error: "Escolha uma opção." };
  const approved = decision.data === "approve" ? form.getAll("approved").map(String).filter((v) => z.uuid().safeParse(v).success) : [];
  if (decision.data === "approve" && approved.length === 0) return { error: "Marque ao menos um item para aprovar, ou use “Recusar orçamento”." };
  const note = String(form.get("note") ?? "").trim() || null;
  const { error } = await ctx.supabase.rpc("decide_quote", {
    p_so: so.id, p_approved: approved, p_fingerprint: String(form.get("seen") ?? ""), p_decision: decision.data === "clarify" ? "clarification_requested" : decision.data === "reject" ? "rejected" : "approved_partial", p_note: note,
  });
  if (error?.message.includes("QUOTE_CHANGED")) revalidatePath(`/app/agendamentos/os/${so.id}`); // mostra o orçamento novo junto com o aviso
  if (error) return { error: dbErrorMessage(error.message) };
  const title = decision.data === "clarify" ? `Cliente pediu esclarecimento na OS ${so.number}` : decision.data === "reject" ? `Orçamento da OS ${so.number} recusado` : `Orçamento da OS ${so.number} aprovado`;
  await notifyUsers(await workshopStaff(so.workshop_id), { kind: "service_order", title, body: note ?? (decision.data === "approve" ? approved.length === 1 ? "1 item aprovado." : `${approved.length} itens aprovados.` : "Veja os detalhes na OS."), link: `/app/oficina/os/${so.id}` });
  revalidatePath(`/app/agendamentos/os/${so.id}`);
  return { ok: decision.data === "clarify" ? "Pergunta enviada à oficina." : "Decisão registrada. A oficina foi avisada." };
}

/** Confirma o checklist, com assinatura desenhada (PNG) ou só pela conta autenticada. */
export async function confirmChecklist(_: State, form: FormData): Promise<State> {
  const { ctx, so } = await soForCustomer(String(form.get("so")));
  const id = z.uuid().safeParse(form.get("checklist_id"));
  if (!so || !id.success) return { error: "Checklist não encontrado." };
  const up = await receiveUploads(form);
  if (up.error) return { error: up.error };
  const [signature] = pickedFiles(form, "signature");
  let path: string | null = null;
  if (form.get("mode") === "draw") {
    if (!signature) return { error: "Desenhe a assinatura ou escolha confirmar pela conta." };
    if (signature.type !== "image/png" || signature.size > 1_000_000) return { error: "Assinatura inválida. Limpe e desenhe de novo." };
    path = await uploadWorkshopFile(ctx.supabase, "signature", so.id, signature);
    if (!path) return { error: "Não foi possível guardar a assinatura. Tente de novo." };
  }
  const { error } = await ctx.supabase.rpc("confirm_checklist", { p_checklist: id.data, p_fingerprint: String(form.get("seen") ?? ""), p_signature_path: path });
  if (error?.message.includes("CHECKLIST_CHANGED")) revalidatePath(`/app/agendamentos/os/${so.id}`); // mostra o checklist novo junto com o aviso
  if (error) return { error: dbErrorMessage(error.message) };
  await notifyUsers(await workshopStaff(so.workshop_id), { kind: "service_order", title: `Checklist da OS ${so.number} confirmado`, body: path ? "O cliente conferiu e assinou o checklist." : "O cliente conferiu e confirmou o checklist.", link: `/app/oficina/os/${so.id}` });
  revalidatePath(`/app/agendamentos/os/${so.id}`);
  return { ok: "Checklist confirmado." };
}

export async function submitReview(_: State, form: FormData): Promise<State> {
  const { ctx, so } = await soForCustomer(String(form.get("so")));
  if (!so) return { error: "OS não encontrada." };
  const p = z.object({ rating: z.coerce.number().int().min(1, "Escolha de 1 a 5 estrelas.").max(5), comment: z.string().trim().max(2000) })
    .safeParse({ rating: form.get("rating") ?? 0, comment: String(form.get("comment") ?? "") });
  if (!p.success) return { error: p.error.issues[0]?.message };
  const { error } = await ctx.supabase.from("reviews").insert({ workshop_id: so.workshop_id, author_id: ctx.user.id, service_order_id: so.id, rating: p.data.rating, comment: p.data.comment || null });
  if (error) return { error: error.code === "23505" ? "Você já avaliou este atendimento." : dbErrorMessage(error.message) };
  revalidatePath(`/app/agendamentos/os/${so.id}`);
  return { ok: "Obrigado pela avaliação!" };
}
