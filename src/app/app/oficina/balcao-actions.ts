"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { env } from "@/lib/env";
import { brasiliaLocalToIso } from "@/lib/format";
import { newToken, hashToken } from "@/lib/tokens";
import { receiveUploads } from "@/lib/uploads";
import { dbErrorMessage, vehicleSchema } from "@/lib/validation";
import { ORDER_FILE_KINDS } from "@/lib/walk-in";
import { canManageWorkshop, requireWorkshop } from "@/lib/workshop";
import { pickedFiles, uploadWorkshopFile, validateFiles, WORKSHOP_BUCKET } from "@/lib/workshop-files";
import { notifyUsers, orgDecisionMakers } from "@/lib/notifications/inapp";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeRecompute } from "@/lib/vehicles";

type State = { error?: string; ok?: string; fieldErrors?: Record<string, string> } | undefined;
export type LinkState = { error?: string; url?: string } | undefined;

const contact = z.object({
  name: z.string().trim().min(2, "Informe o nome do cliente.").max(120, "Use até 120 letras."),
  phone: z.string().trim().max(30, "Telefone muito longo."),
  email: z.union([z.literal(""), z.email("E-mail inválido.")]),
});
const readContact = (form: FormData) => contact.safeParse({ name: form.get("name") ?? "", phone: form.get("phone") ?? "", email: String(form.get("email") ?? "").trim() });
const readVehicle = (form: FormData, km?: number) => vehicleSchema.safeParse({
  vehicle_type: form.get("vehicle_type"), make_name: form.get("make_name"), model_name: form.get("model_name"), model_year: form.get("model_year"), plate: form.get("plate"),
  hull_registration: form.get("hull_registration"), fuel: form.get("fuel") ?? "", color: form.get("color"), current_km: km == null ? form.get("current_km") : String(km),
  version_name: null, manufacture_year: null, engine: null, transmission: null, category: null, weekly_km_avg: null, usage_type: "mixed", severe_usage: null, severe_conditions: [], notes: null,
});
function problems(...errors: (z.ZodError | undefined)[]): State {
  const fieldErrors: Record<string, string> = {};
  for (const e of errors) for (const i of e?.issues ?? []) fieldErrors[String(i.path[0])] ??= i.message;
  return { error: Object.keys(fieldErrors).length === 1 ? "Revise o campo destacado." : "Revise os campos destacados.", fieldErrors };
}

/** Cadastra no balcão o cliente que não usa o app, ou mais um veículo dele. Segue direto para a OS ou para o horário. */
export async function saveWalkIn(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  const existing = z.uuid().safeParse(form.get("customer_id"));
  const c = existing.success ? null : readContact(form);
  const v = readVehicle(form);
  if ((c && !c.success) || !v.success) return problems(c?.error, v.error);
  if (!existing.success && form.get("consent") !== "on") return { error: "Confirme que o cliente sabe deste cadastro.", fieldErrors: { consent: "Marque para continuar." } };
  const { vehicle_type, make_name, model_name, model_year, plate, hull_registration, fuel, color, current_km } = v.data;
  const { data, error } = await w.supabase.rpc("register_walk_in", {
    p_ws: w.workshop.id, p_customer: existing.success ? existing.data : null, p_name: c?.data?.name ?? null, p_phone: c?.data?.phone ?? null, p_email: c?.data?.email ?? null,
    p_vehicle: { vehicle_type, make_name, model_name, model_year, plate, hull_registration, fuel, color, current_km },
  });
  if (error || typeof data !== "string") return { error: dbErrorMessage(error?.message, { type: vehicle_type }) };
  revalidatePath("/app/oficina/clientes");
  redirect(form.get("next") === "agenda" ? `/app/oficina/agenda/novo?veiculo=${data}` : `/app/oficina/os/nova?veiculo=${data}`);
}

export async function editWalkIn(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  const id = z.uuid().safeParse(form.get("id"));
  const vehicle = z.uuid().safeParse(form.get("vehicle_id"));
  if (!id.success) return { error: "Cliente não encontrado." };
  const c = readContact(form);
  const v = vehicle.success ? readVehicle(form, 0) : null; // a leitura não muda por aqui
  if (!c.success || (v && !v.success)) return problems(c.error, v?.error);
  const d = v?.data;
  const { error } = await w.supabase.rpc("update_walk_in", {
    p_customer: id.data, p_name: c.data.name, p_phone: c.data.phone, p_email: c.data.email, p_vehicle: vehicle.success ? vehicle.data : null,
    p_data: d ? { vehicle_type: d.vehicle_type, make_name: d.make_name, model_name: d.model_name, model_year: d.model_year, plate: d.plate, hull_registration: d.hull_registration, fuel: d.fuel, color: d.color } : null,
  });
  if (error) return { error: dbErrorMessage(error.message, { type: d?.vehicle_type }) };
  revalidatePath(`/app/oficina/clientes/${id.data}`);
  return { ok: "Dados salvos." };
}

/** Pedido de remoção do cliente (LGPD). O banco confere o papel de quem pediu e se não há atendimento aberto. */
export async function eraseWalkIn(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success || !canManageWorkshop(w.wsRole)) return { error: "Só o responsável ou o gerente remove os dados de um cliente." };
  const { data } = await w.supabase.from("workshop_customers").select("id").eq("id", id.data).eq("workshop_id", w.workshop.id).maybeSingle();
  if (!data) return { error: "Cliente não encontrado." };
  const { error } = await createAdminClient().rpc("erase_walk_in", { p_customer: id.data, p_actor: w.user.id }); // acesso conferido acima
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath("/app/oficina", "layout");
  redirect("/app/oficina/clientes?removido=1");
}

const moved = z.object({ user_id: z.uuid(), vehicles: z.array(z.uuid()) });
/** O que impede a passagem e só o cliente resolve. */
const CUSTOMER_STEP: [string, string][] = [
  ["CLAIM_VEHICLE_LIMIT", "Seu plano não tem espaço para os veículos que a oficina vai passar. Mude de plano ou arquive um veículo e avise a oficina."],
  ["CLAIM_VEHICLE_EXISTS", "Você já tem na garagem um veículo ativo com a mesma placa ou inscrição. Arquive esse veículo e avise a oficina."],
];

/** Resposta ao pedido do cliente de levar o cadastro para a conta dele. Só responsável ou gerente; o banco confere e muda tudo de uma vez. */
export async function decideClaim(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  const p = z.object({ id: z.uuid(), claim: z.uuid(), accept: z.enum(["yes", "no"]) }).safeParse({ id: form.get("id"), claim: form.get("claim"), accept: form.get("accept") });
  if (!p.success) return { error: "Pedido não encontrado. Atualize a página." };
  if (!canManageWorkshop(w.wsRole)) return { error: "Só o responsável ou o gerente responde a este pedido." };
  const accept = p.data.accept === "yes";
  const { data, error } = await w.supabase.rpc("decide_walk_in_claim", { p_claim: p.data.claim, p_accept: accept });
  if (error) {
    const step = CUSTOMER_STEP.find(([code]) => error.message.includes(code));
    if (step) {
      const { data: claim } = await w.supabase.from("walk_in_claims").select("user_id").eq("id", p.data.claim).eq("workshop_id", w.workshop.id).maybeSingle<{ user_id: string }>();
      if (claim) await notifyUsers([claim.user_id], { kind: "service_order", title: `Falta um passo para receber o veículo de ${w.workshop.name}`, body: step[1], link: "/app/veiculos", dedupeKey: `assumir:${p.data.claim}:${step[0]}` });
    }
    return { error: dbErrorMessage(error.message) };
  }
  const r = moved.safeParse(data);
  if (r.success) {
    const { user_id, vehicles } = r.data;
    // Cadastro de balcão não tem plano de manutenção: ele nasce quando o veículo entra na garagem.
    for (let i = 0; i < vehicles.length; i += 10) await Promise.all(vehicles.slice(i, i + 10).map((v) => safeRecompute(v)));
    await notifyUsers([user_id], accept
      ? { kind: "service_order", title: "O veículo está na sua garagem", body: `${w.workshop.name} confirmou o seu pedido. As ordens de serviço estão em Agendamentos.`, link: "/app/veiculos" }
      : { kind: "service_order", title: "A oficina não confirmou o seu pedido", body: `${w.workshop.name} não passou o veículo para a sua conta. Se foi engano, fale com a oficina.` });
  }
  revalidatePath("/app/oficina", "layout");
  if (accept) redirect("/app/oficina/clientes?assumido=1");
  return { ok: "Pedido recusado." };
}

/** Horário combinado por telefone ou no balcão: nasce confirmado, dentro das vagas da oficina. */
export async function bookWalkIn(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  const start = String(form.get("slot") ?? "") || brasiliaLocalToIso(String(form.get("requested_start") ?? ""));
  if (!start) return { error: "Revise o campo destacado.", fieldErrors: { [form.has("slot") ? "slot" : "requested_start"]: "Escolha o dia e o horário." } };
  const p = z.object({ vehicle: z.uuid(), services: z.array(z.uuid()).max(20), start: z.iso.datetime({ offset: true }), description: z.string().trim().max(2000) })
    .safeParse({ vehicle: form.get("vehicle_id"), services: form.getAll("service_ids").map(String), start, description: String(form.get("description") ?? "") });
  if (!p.success) return { error: "Dados inválidos. Atualize a página e tente de novo." };
  const { error } = await w.supabase.rpc("book_walk_in", { p_ws: w.workshop.id, p_vehicle: p.data.vehicle, p_start: p.data.start, p_services: p.data.services, p_description: p.data.description || null });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath("/app/oficina/agenda");
  redirect("/app/oficina/agenda?marcado=1");
}

// ---------- Link e resposta do cliente ----------------------------------------
/** O link completo aparece só agora; o banco guarda apenas o hash. */
export async function createOrderLink(soId: string, _: LinkState, _form: FormData): Promise<LinkState> {
  void _form;
  const w = await requireWorkshop();
  if (!z.uuid().safeParse(soId).success) return { error: "OS não encontrada." };
  const token = newToken();
  const { error } = await w.supabase.rpc("create_order_link", { p_so: soId, p_token_hash: hashToken(token) });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath(`/app/oficina/os/${soId}`);
  return { url: new URL(`/os/${token}`, env.appUrl).toString() };
}

export async function closeOrderLinks(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { error: "OS não encontrada." };
  const { error } = await w.supabase.rpc("revoke_order_links", { p_so: id.data });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath(`/app/oficina/os/${id.data}`);
  return { ok: "Links encerrados. Quem tiver o endereço não abre mais a OS." };
}

/** Resposta dada pessoalmente ou por telefone. Fica identificada como registrada pela oficina, inclusive para o cliente. */
export async function recordAnswer(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  const id = z.uuid().safeParse(form.get("id"));
  const decision = z.enum(["approve", "reject"]).safeParse(form.get("decision"));
  if (!id.success || !decision.success) return { error: "Escolha a resposta do cliente." };
  const approved = decision.data === "approve" ? form.getAll("approved").map(String).filter((x) => z.uuid().safeParse(x).success) : [];
  if (decision.data === "approve" && !approved.length) return { error: "Marque ao menos um item aprovado, ou escolha que o cliente recusou tudo." };
  const note = String(form.get("note") ?? "").trim();
  if (note.length < 5) return { error: "Revise o campo destacado.", fieldErrors: { note: "Conte como o cliente respondeu (mínimo 5 letras)." } };
  const { error } = await w.supabase.rpc("record_quote_answer", {
    p_so: id.data, p_approved: approved, p_decision: decision.data === "approve" ? "approved_partial" : "rejected", p_fingerprint: String(form.get("seen") ?? ""), p_note: note,
  });
  if (error?.message.includes("QUOTE_CHANGED")) { revalidatePath(`/app/oficina/os/${id.data}`); return { error: "O orçamento mudou depois que você abriu esta página. Nada foi registrado. Confira os itens e envie de novo." }; }
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath(`/app/oficina/os/${id.data}`);
  return { ok: "Resposta registrada no seu nome." };
}

// ---------- Arquivos da OS ------------------------------------------------------
export async function addOrderFiles(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  const p = z.object({ id: z.uuid(), kind: z.enum(ORDER_FILE_KINDS), note: z.string().trim().max(300, "Use até 300 letras.") }).safeParse({ id: form.get("id"), kind: form.get("kind"), note: String(form.get("note") ?? "") });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Dados inválidos." };
  const { data } = await w.supabase.from("service_orders").select("id, number, vehicle_id, vehicles(org_id)").eq("id", p.data.id).eq("workshop_id", w.workshop.id).maybeSingle();
  const so = data as unknown as { id: string; number: number; vehicle_id: string; vehicles: { org_id: string } | null } | null;
  if (!so) return { error: "OS não encontrada." };
  const up = await receiveUploads(form);
  if (up.error) return { error: up.error };
  const photos = pickedFiles(form, "photos"), documents = pickedFiles(form, "documents");
  if (!photos.length && !documents.length) return { error: "Escolha ao menos uma foto ou um documento." };
  const invalid = await validateFiles(photos, { max: 10, imagesOnly: true }) ?? await validateFiles(documents, { max: 5 });
  if (invalid) return { error: invalid };
  const visible = form.get("visible") === "on";
  const files = [...photos, ...documents];
  let saved = 0, problem = "";
  for (const file of files) {
    const path = await uploadWorkshopFile(w.supabase, "order", so.id, file);
    if (!path) { problem = "O envio falhou."; break; }
    const { error } = await w.supabase.from("service_order_files").insert({
      service_order_id: so.id, kind: p.data.kind, path, name: file.name.slice(-160) || "arquivo", mime_type: file.type, note: p.data.note || null, visible_to_customer: visible, created_by: w.user.id,
    });
    if (error) { await w.supabase.storage.from(WORKSHOP_BUCKET).remove([path]); problem = dbErrorMessage(error.message); break; }
    saved++;
  }
  if (visible && saved && so.vehicles) await notifyUsers(await orgDecisionMakers(so.vehicles.org_id), {
    kind: "service_order", title: `${saved === 1 ? "Novo arquivo" : "Novos arquivos"} na OS ${so.number}`, body: `${w.workshop.name} anexou ${saved === 1 ? "um arquivo" : `${saved} arquivos`} ao seu atendimento.`,
    link: `/app/agendamentos/os/${so.id}`, orgId: so.vehicles.org_id, vehicleId: so.vehicle_id,
  });
  revalidatePath(`/app/oficina/os/${so.id}`);
  if (problem) return { error: `${saved} de ${files.length} guardados. ${problem} Envie os restantes de novo.` };
  return { ok: saved === 1 ? "Arquivo guardado." : `${saved} arquivos guardados.` };
}

export async function removeOrderFile(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  const p = z.object({ id: z.uuid(), file: z.uuid() }).safeParse({ id: form.get("id"), file: form.get("file") });
  if (!p.success) return { error: "Arquivo não encontrado." };
  const { data, error } = await w.supabase.from("service_order_files").delete().eq("id", p.data.file).eq("service_order_id", p.data.id).select("id");
  if (error) return { error: dbErrorMessage(error.message) };
  if (!data.length) return { error: "Este arquivo não está mais na OS. Atualize a página." };
  revalidatePath(`/app/oficina/os/${p.data.id}`);
  return undefined;
}

export async function showOrderFile(_: State, form: FormData): Promise<State> {
  const w = await requireWorkshop();
  const p = z.object({ id: z.uuid(), file: z.uuid() }).safeParse({ id: form.get("id"), file: form.get("file") });
  if (!p.success) return { error: "Arquivo não encontrado." };
  const { data, error } = await w.supabase.from("service_order_files").update({ visible_to_customer: true }).eq("id", p.data.file).eq("service_order_id", p.data.id).select("id");
  if (error || !data.length) return { error: dbErrorMessage(error?.message) };
  revalidatePath(`/app/oficina/os/${p.data.id}`);
  return undefined;
}
