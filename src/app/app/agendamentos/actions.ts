"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canManage, getContext } from "@/lib/auth";
import { dbErrorMessage } from "@/lib/validation";
import { brasiliaLocalToIso, formatDateTime, vehicleLabel } from "@/lib/format";
import { notifyUsers, workshopStaff } from "@/lib/notifications/inapp";

type State = { error?: string; ok?: string } | undefined;
const GRANT_DAYS = 90;

export async function requestAppointment(_: State, form: FormData): Promise<State> {
  const ctx = await getContext();
  if (!canManage(ctx.role)) return { error: "Somente titular, administrador ou gestor da conta pode agendar e autorizar oficinas." };
  const p = z.object({
    workshop_id: z.uuid(),
    vehicle_id: z.uuid("Escolha o veículo."),
    catalog_ids: z.array(z.uuid()).max(30),
    description: z.string().trim().max(2000).transform((v) => v || null),
    contact_name: z.string().trim().min(2, "Informe seu nome.").max(120),
    contact_phone: z.string().trim().max(30).transform((v) => v || null),
    scope: z.enum(["basic", "history"]),
  }).safeParse({
    workshop_id: form.get("workshop_id"), vehicle_id: form.get("vehicle_id"), catalog_ids: form.getAll("catalog_ids").map(String),
    description: String(form.get("description") ?? ""), contact_name: String(form.get("contact_name") ?? ""),
    contact_phone: String(form.get("contact_phone") ?? ""), scope: form.get("share_history") ? "history" : "basic",
  });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Revise os dados." };
  const start = brasiliaLocalToIso(String(form.get("requested_start") ?? ""));
  if (!start) return { error: "Escolha data e horário." };
  const d = p.data;

  const { data: v } = await ctx.supabase.from("vehicles").select("id, org_id, make_name, model_name, model_year").eq("id", d.vehicle_id).eq("org_id", ctx.org.id).maybeSingle();
  if (!v) return { error: "Veículo não encontrado nesta conta." };

  const { data: appt, error } = await ctx.supabase.from("appointments").insert({
    vehicle_id: d.vehicle_id, org_id: ctx.org.id, workshop_id: d.workshop_id, requested_by: ctx.user.id, requested_start: start,
    catalog_ids: d.catalog_ids, description: d.description, contact_name: d.contact_name, contact_phone: d.contact_phone,
  }).select("id").single();
  if (error) return { error: dbErrorMessage(error.message) };

  // autorização de acesso ao veículo para a oficina (revogável a qualquer momento)
  const now = new Date();
  const { data: existing } = await ctx.supabase.from("vehicle_access_grants").select("id, scope")
    .eq("vehicle_id", d.vehicle_id).eq("workshop_id", d.workshop_id).is("revoked_at", null).or(`expires_at.is.null,expires_at.gt.${now.toISOString()}`);
  const covers = (existing ?? []).some((g: { scope: string }) => g.scope === d.scope || g.scope === "documents" || (d.scope === "basic"));
  if (!covers) {
    const { error: gErr } = await ctx.supabase.from("vehicle_access_grants").insert({
      vehicle_id: d.vehicle_id, workshop_id: d.workshop_id, scope: d.scope, appointment_id: appt.id, granted_by: ctx.user.id,
      expires_at: new Date(now.getTime() + GRANT_DAYS * 86400_000).toISOString(),
    });
    if (gErr) console.warn("[easycare] autorização não criada:", gErr.message);
  }

  await notifyUsers(await workshopStaff(d.workshop_id), {
    kind: "appointment", title: "Novo pedido de agendamento",
    body: `${d.contact_name} pediu horário para ${vehicleLabel(v)} em ${formatDateTime(start)}.`, link: "/app/oficina/agenda",
  });
  revalidatePath("/app/agendamentos");
  redirect("/app/agendamentos?pedido=1");
}

export async function updateMyAppointment(form: FormData) {
  const ctx = await getContext();
  const id = z.uuid().safeParse(form.get("id"));
  const action = form.get("action");
  if (!id.success || (action !== "cancel" && action !== "accept")) return;
  const { data } = await ctx.supabase.from("appointments").update({ status: action === "cancel" ? "canceled" : "confirmed" })
    .eq("id", id.data).eq("org_id", ctx.org.id).select("workshop_id, contact_name, confirmed_start").maybeSingle();
  if (data) {
    await notifyUsers(await workshopStaff(data.workshop_id), {
      kind: "appointment", title: action === "cancel" ? "Agendamento cancelado pelo cliente" : "Cliente aceitou o novo horário",
      body: `${data.contact_name ?? "Cliente"}${action === "accept" ? ` confirmou ${formatDateTime(data.confirmed_start)}` : " cancelou o agendamento"}.`, link: "/app/oficina/agenda",
    });
  }
  revalidatePath("/app/agendamentos");
}

export async function revokeGrant(form: FormData) {
  const ctx = await getContext();
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success || !canManage(ctx.role)) return;
  await ctx.supabase.from("vehicle_access_grants").update({ revoked_at: new Date().toISOString() }).eq("id", id.data).is("revoked_at", null);
  revalidatePath("/app/agendamentos");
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
    p_so: so.id, p_approved: approved, p_decision: decision.data === "clarify" ? "clarification_requested" : decision.data === "reject" ? "rejected" : "approved_partial", p_note: note,
  });
  if (error) return { error: dbErrorMessage(error.message) };
  const title = decision.data === "clarify" ? `Cliente pediu esclarecimento na OS ${so.number}` : decision.data === "reject" ? `Orçamento da OS ${so.number} recusado` : `Orçamento da OS ${so.number} aprovado`;
  await notifyUsers(await workshopStaff(so.workshop_id), { kind: "service_order", title, body: note ?? (decision.data === "approve" ? `${approved.length} item(ns) aprovado(s).` : "Veja os detalhes na OS."), link: `/app/oficina/os/${so.id}` });
  revalidatePath(`/app/agendamentos/os/${so.id}`);
  return { ok: decision.data === "clarify" ? "Pergunta enviada à oficina." : "Decisão registrada. A oficina foi avisada." };
}

export async function confirmChecklist(form: FormData) {
  const { ctx, so } = await soForCustomer(String(form.get("so")));
  const id = z.uuid().safeParse(form.get("checklist_id"));
  if (!so || !id.success) return;
  await ctx.supabase.rpc("confirm_checklist", { p_checklist: id.data });
  revalidatePath(`/app/agendamentos/os/${so.id}`);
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
