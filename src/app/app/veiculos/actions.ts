"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canManage, getContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { accessError, vehicleErrorMessage } from "@/lib/telemetry/access";
import { dbErrorMessage, intervalSchema, specsSchema, validateUpload, vehicleSchema, VEHICLE_TYPES } from "@/lib/validation";
import { usageCopy, usageUnit } from "@/lib/usage";
import { PHOTO_UNREADABLE, withoutPhotoMetadata } from "@/lib/photo-privacy";
import { receiveUploads } from "@/lib/uploads";
import { getVehicleOr404, safeRecompute, storagePath, uploadToStorage, BUCKET } from "@/lib/vehicles";
import { todayIso } from "@/lib/format";
import { numberErrors, parseUsage, parseMoney, parseQuantity, parseWhole, type FieldNumber } from "@/lib/form-numbers";
import { voidedKm, type KmFromVoided } from "@/lib/voided-km";
import type { DocumentType, PerformerType } from "@/lib/types";

/** `kmFromVoided`: a km atual do veículo veio do registro que acabou de ser anulado. Ofereça "Corrigir quilometragem". */
export type ActionState = { error?: string; ok?: string; fieldErrors?: Record<string, string>; kmFromVoided?: KmFromVoided } | undefined;

function vehicleInput(form: FormData) {
  return vehicleSchema.safeParse({
    vehicle_type: form.get("vehicle_type"),
    make_name: form.get("make_name"),
    model_name: form.get("model_name"),
    version_name: form.get("version_name"),
    manufacture_year: form.get("manufacture_year"),
    model_year: form.get("model_year"),
    engine: form.get("engine"),
    fuel: form.get("fuel") ?? "",
    transmission: form.get("transmission") ?? "",
    category: form.get("category"),
    plate: form.get("plate"),
    hull_registration: form.get("hull_registration"),
    color: form.get("color"),
    current_km: form.get("current_km"),
    weekly_km_avg: form.get("weekly_km_avg"),
    usage_type: form.get("usage_type") ?? "mixed",
    severe_usage: form.get("severe_usage"),
    severe_conditions: form.getAll("severe_conditions").map(String),
    notes: form.get("notes"),
  });
}

function fieldErrors(error: z.ZodError) {
  const out: Record<string, string> = {};
  for (const i of error.issues) out[String(i.path[0] ?? "form")] ??= i.message;
  return out;
}

export async function createVehicle(_: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await getContext();
  if (!canManage(ctx.role)) return { error: "Seu papel nesta conta não permite cadastrar veículos." };
  const parsed = vehicleInput(form);
  if (!parsed.success) return { error: "Revise os campos destacados.", fieldErrors: fieldErrors(parsed.error) };

  // A foto é conferida antes: um arquivo ruim volta como erro, e não como veículo sem foto.
  const up = await receiveUploads(form);
  if (up.error) return { error: up.error };
  const photo = await readPhoto(form);
  if (photo.error) return { error: photo.error };

  const { data, error } = await ctx.supabase
    .from("vehicles")
    .insert({ ...parsed.data, org_id: ctx.org.id, created_by: ctx.user.id, current_km_updated_at: new Date().toISOString() })
    .select("id")
    .single();
  if (error) { await up.keep(); return { error: dbErrorMessage(error.message) }; }

  const photoError = photo.file ? await savePhoto(data.id, ctx.org.id, photo.file) : null;
  if (photoError) console.warn("[easycare] foto não salva:", photoError);
  await safeRecompute(data.id);
  revalidatePath("/app", "layout");
  redirect(`/app/veiculos/${data.id}?novo=1${photoError ? "&foto=0" : ""}`);
}

/** Foto escolhida no formulário, conferida e sem metadados. */
async function readPhoto(form: FormData): Promise<{ file?: File; error?: string }> {
  const original = form.get("photo");
  if (!(original instanceof File) || original.size === 0) return {};
  const invalid = validateUpload(original);
  if (invalid || !original.type.startsWith("image/")) return { error: invalid ?? "A foto precisa ser uma imagem." };
  const file = await withoutPhotoMetadata(original);
  return file ? { file } : { error: `${original.name}: ${PHOTO_UNREADABLE}` };
}

async function savePhoto(vehicleId: string, orgId: string, file: File): Promise<string | null> {
  const ctx = await getContext();
  const path = storagePath(orgId, vehicleId, file.name);
  const { error: rowErr } = await ctx.supabase.from("vehicle_documents").insert({
    vehicle_id: vehicleId, org_id: orgId, doc_type: "photo", title: "Foto do veículo",
    storage_path: path, mime_type: file.type, size_bytes: file.size, uploaded_by: ctx.user.id,
  });
  if (rowErr) return dbErrorMessage(rowErr.message);
  const upErr = await uploadToStorage(ctx.supabase, path, file);
  if (upErr) {
    await createAdminClient().from("vehicle_documents").delete().eq("storage_path", path);
    return "Falha no envio da foto.";
  }
  await ctx.supabase.from("vehicles").update({ photo_path: path }).eq("id", vehicleId);
  return null;
}

export async function updateVehicle(vehicleId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await getContext();
  const vehicle = await getVehicleOr404(ctx.supabase, vehicleId);
  const no = await accessError(ctx.supabase, vehicle.id, "manage", "Sem permissão para editar este veículo.");
  if (no) return { error: no };
  const next = VEHICLE_TYPES.find((t) => t === form.get("vehicle_type"));
  if (next && usageUnit(next) !== usageUnit(vehicle.vehicle_type) && vehicle.current_km > 0) return { error: dbErrorMessage("USAGE_UNIT_LOCKED") };
  const parsed = vehicleInput(form);
  if (!parsed.success) return { error: "Revise os campos destacados.", fieldErrors: fieldErrors(parsed.error) };
  // A quilometragem não é editada aqui: ela muda apenas por leituras registradas.
  const { current_km: _km, ...rest } = parsed.data;
  void _km;
  const up = await receiveUploads(form);
  if (up.error) return { error: up.error };
  const photo = await readPhoto(form);
  if (photo.error) return { error: photo.error };
  const { error } = await ctx.supabase.from("vehicles").update(rest).eq("id", vehicle.id);
  if (error) { await up.keep(); return { error: dbErrorMessage(error.message) }; }
  const photoError = photo.file ? await savePhoto(vehicle.id, vehicle.org_id, photo.file) : null;
  if (photoError) return { error: photoError };
  await safeRecompute(vehicle.id);
  revalidatePath(`/app/veiculos/${vehicle.id}`);
  redirect(`/app/veiculos/${vehicle.id}`);
}

export async function setArchived(vehicleId: string, archived: boolean): Promise<ActionState> {
  const ctx = await getContext();
  const vehicle = await getVehicleOr404(ctx.supabase, vehicleId);
  const no = await accessError(ctx.supabase, vehicle.id, "manage", "Sem permissão para arquivar ou reativar este veículo.");
  if (no) return { error: no };
  const { error } = await ctx.supabase.from("vehicles").update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", vehicle.id);
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath("/app", "layout");
  return { ok: archived ? "Veículo arquivado. O histórico foi preservado." : "Veículo reativado." };
}

export async function addOdometerReading(vehicleId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await getContext();
  const vehicle = await getVehicleOr404(ctx.supabase, vehicleId);
  const no = await accessError(ctx.supabase, vehicle.id, "log", "Sem permissão para atualizar a quilometragem.");
  if (no) return { error: no };
  const copy = usageCopy(vehicle.vehicle_type);
  const unit = usageUnit(vehicle.vehicle_type);
  const km = parseUsage(form.get("km"), unit, { required: copy.required });
  const weekly = parseWhole(form.get("weekly_km_avg"), unit === "h" ? { max: 168, invalid: "Média semanal inválida. Uma semana tem 168 horas." } : { max: 50_000, invalid: "Média semanal inválida. Use só números, como 300." });
  const bad = numberErrors({ km, weekly_km_avg: weekly });
  if (bad) return bad;
  const note = String(form.get("note") ?? "").slice(0, 500) || null;
  const { error } = await ctx.supabase.from("vehicle_odometer_readings").insert({ vehicle_id: vehicle.id, km: km.value, recorded_by: ctx.user.id, source: "manual", note });
  if (error) return { error: await vehicleErrorMessage(ctx.supabase, vehicle.id, error.message, vehicle.vehicle_type) };
  let weeklySaved = true;
  if (weekly.value !== null) {
    weeklySaved = !(await accessError(ctx.supabase, vehicle.id, "manage", "Sem permissão."))
      && !(await ctx.supabase.from("vehicles").update({ weekly_km_avg: weekly.value }).eq("id", vehicle.id)).error;
  }
  await safeRecompute(vehicle.id);
  revalidatePath("/app", "layout");
  return { ok: weeklySaved ? copy.saved : copy.savedNoWeekly };
}

/** Correção (para mais ou para menos). O banco confere o papel, exige o motivo e registra na auditoria. */
export async function correctOdometer(vehicleId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await getContext();
  const vehicle = await getVehicleOr404(ctx.supabase, vehicleId);
  const km = parseUsage(form.get("km"), usageUnit(vehicle.vehicle_type), { required: usageCopy(vehicle.vehicle_type).required });
  const bad = numberErrors({ km });
  if (bad) return bad;
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < 5) return { error: "Escreva o motivo (mínimo 5 letras)." };
  const { error } = await ctx.supabase.rpc("correct_odometer", { p_vehicle: vehicle.id, p_km: km.value, p_reason: reason.slice(0, 300) });
  if (error) return { error: dbErrorMessage(error.message, { type: vehicle.vehicle_type }) };
  await safeRecompute(vehicle.id);
  revalidatePath("/app", "layout");
  return { ok: usageCopy(vehicle.vehicle_type).corrected };
}

const recordSchema = z.object({
  title: z.string().trim().min(2, "Descreva o serviço.").max(160),
  performed_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
  performer_type: z.enum(["self", "workshop", "third_party"]),
  provider_name: z.string().trim().max(160).optional(),
  description: z.string().trim().max(4000).optional(),
  notes: z.string().trim().max(2000).optional(),
  catalog_ids: z.array(z.uuid()).max(30),
});

/** Peças (linhas dinâmicas do formulário). Linha sem nome é ignorada; número inválido diz em qual peça está. */
function readParts(form: FormData) {
  const col = (name: string) => form.getAll(name).map(String);
  const [brands, references, quantities, warranties] = ["part_brand", "part_reference", "part_quantity", "part_warranty"].map(col);
  const errors: string[] = [];
  const rows = col("part_name").flatMap((raw, i) => {
    const name = raw.trim();
    if (!name) return [];
    const read = (n: FieldNumber) => { if (n.error) errors.push(`${name}: ${n.error}`); return n.value; };
    return [{
      name, brand: brands[i]?.trim() || null, reference: references[i]?.trim() || null,
      quantity: read(parseQuantity(quantities[i], { max: 100_000 })) ?? 1,
      warranty_months: read(parseWhole(warranties[i], { max: 240, invalid: "Garantia inválida. Informe de 0 a 240 meses." })),
    }];
  });
  return { rows, error: errors.length ? errors.join(" ") : undefined };
}

export async function recordMaintenance(vehicleId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await getContext();
  const vehicle = await getVehicleOr404(ctx.supabase, vehicleId);
  const no = await accessError(ctx.supabase, vehicle.id, "log", "Sem permissão para registrar manutenções.");
  if (no) return { error: no };
  const parsed = recordSchema.safeParse({
    title: form.get("title"),
    performed_at: form.get("performed_at"),
    performer_type: form.get("performer_type"),
    provider_name: form.get("provider_name") ?? undefined,
    description: form.get("description") ?? undefined,
    notes: form.get("notes") ?? undefined,
    catalog_ids: form.getAll("catalog_ids").map(String),
  });
  const km = parseUsage(form.get("km"), usageUnit(vehicle.vehicle_type), { required: usageCopy(vehicle.vehicle_type).required });
  const labor = parseMoney(form.get("labor_cost"));
  const partsCost = parseMoney(form.get("parts_cost"));
  const parts = readParts(form);
  const bad = numberErrors({ km, labor_cost: labor, parts_cost: partsCost, parts: { value: null, error: parts.error } });
  if (!parsed.success || bad) return { error: "Nada foi salvo. Revise os campos destacados.", fieldErrors: { ...bad?.fieldErrors, ...(parsed.success ? {} : fieldErrors(parsed.error)) } };
  if (parsed.data.performed_at > todayIso()) return { error: "Nada foi salvo. Revise o campo destacado.", fieldErrors: { performed_at: "A data do serviço não pode estar no futuro." } };

  const up = await receiveUploads(form);
  if (up.error) return { error: up.error };
  const files: File[] = [];
  for (const f of form.getAll("files")) {
    if (!(f instanceof File) || f.size === 0) continue;
    const invalid = validateUpload(f);
    if (invalid) return { error: invalid };
    const clean = await withoutPhotoMetadata(f);
    if (!clean) return { error: `${f.name}: ${PHOTO_UNREADABLE}` };
    files.push(clean);
  }

  const { data: recordId, error } = await ctx.supabase.rpc("record_maintenance", {
    p_vehicle: vehicle.id,
    p_title: parsed.data.title,
    p_performed_at: parsed.data.performed_at,
    p_km: km.value,
    p_performer: parsed.data.performer_type as PerformerType,
    p_catalog_ids: parsed.data.catalog_ids,
    p_provider_name: parsed.data.provider_name || null,
    p_labor_cents: labor.value ?? 0,
    p_parts_cents: partsCost.value ?? 0,
    p_description: parsed.data.description || null,
    p_notes: parsed.data.notes || null,
    p_parts: parts.rows,
  });
  if (error) { await up.keep(); return { error: await vehicleErrorMessage(ctx.supabase, vehicle.id, error.message, vehicle.vehicle_type) }; }

  const docType = (String(form.get("doc_type") ?? "invoice") as DocumentType);
  const failed: string[] = [];
  for (const f of files) {
    const path = storagePath(vehicle.org_id, vehicle.id, f.name);
    const { error: rowErr } = await ctx.supabase.from("maintenance_attachments").insert({
      record_id: recordId, vehicle_id: vehicle.id, org_id: vehicle.org_id, doc_type: f.type.startsWith("image/") && docType === "invoice" ? "photo" : docType,
      file_name: f.name.slice(0, 160), storage_path: path, mime_type: f.type, size_bytes: f.size, uploaded_by: ctx.user.id,
    });
    if (rowErr) { failed.push(`${f.name}: ${dbErrorMessage(rowErr.message)}`); continue; }
    const upErr = await uploadToStorage(ctx.supabase, path, f);
    if (upErr) {
      await createAdminClient().from("maintenance_attachments").delete().eq("storage_path", path);
      failed.push(f.name);
    }
  }
  const recomputed = await safeRecompute(vehicle.id);
  revalidatePath("/app", "layout");
  // O serviço já existe: voltar ao formulário faria um novo envio duplicar o registro.
  // A tela monta a mensagem a partir do serviço gravado: item com intervalo, sem intervalo ou nenhum item.
  redirect(`/app/veiculos/${vehicle.id}?aba=historico&registrado=1&servico=${recordId}${recomputed ? "" : "&previsao=0"}${failed.length ? `&anexos=${failed.length}` : ""}`);
}

export async function voidRecord(vehicleId: string, recordId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await getContext();
  await getVehicleOr404(ctx.supabase, vehicleId);
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < 3) return { error: "Informe o motivo da anulação." };
  const { error } = await ctx.supabase.rpc("void_maintenance_record", { p_record: recordId, p_reason: reason.slice(0, 500) });
  if (error) return { error: dbErrorMessage(error.message) };
  await safeRecompute(vehicleId);
  revalidatePath(`/app/veiculos/${vehicleId}`);
  return { ok: "Registro anulado. Ele continua visível no histórico, marcado como anulado.", ...(await voidedKm(ctx.supabase, recordId)) };
}

export async function saveUserInterval(vehicleId: string, catalogId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await getContext();
  const vehicle = await getVehicleOr404(ctx.supabase, vehicleId);
  const no = await accessError(ctx.supabase, vehicle.id, "manage", "Sem permissão para configurar intervalos.");
  if (no) return { error: no };
  const parsed = intervalSchema.safeParse({
    km_interval: form.get("km_interval"),
    months_interval: form.get("months_interval"),
    severe_km_interval: form.get("severe_km_interval"),
    severe_months_interval: form.get("severe_months_interval"),
    technical_notes: form.get("technical_notes"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const row = { ...parsed.data, source_type: "user_defined" as const, confidence: "medium" as const, is_active: true, created_by: ctx.user.id };
  const { data: existing } = await ctx.supabase.from("maintenance_intervals").select("id")
    .eq("vehicle_id", vehicle.id).eq("catalog_id", catalogId).eq("is_active", true).maybeSingle();
  const { error } = existing
    ? await ctx.supabase.from("maintenance_intervals").update(row).eq("id", existing.id)
    : await ctx.supabase.from("maintenance_intervals").insert({ ...row, vehicle_id: vehicle.id, catalog_id: catalogId });
  if (error) return { error: dbErrorMessage(error.message) };
  await safeRecompute(vehicle.id);
  revalidatePath(`/app/veiculos/${vehicle.id}`);
  return { ok: "Intervalo salvo e previsão recalculada." };
}

export async function removeUserInterval(vehicleId: string, intervalId: string): Promise<ActionState> {
  const ctx = await getContext();
  const vehicle = await getVehicleOr404(ctx.supabase, vehicleId);
  const { data, error } = await ctx.supabase.from("maintenance_intervals").update({ is_active: false }).eq("id", intervalId).eq("vehicle_id", vehicle.id).eq("is_active", true).select("id");
  if (error) return { error: dbErrorMessage(error.message) };
  if (data.length === 0) return { error: "Não foi possível remover. O intervalo já foi removido ou você não tem permissão para mudar este veículo." };
  await safeRecompute(vehicle.id);
  revalidatePath(`/app/veiculos/${vehicle.id}`);
  return undefined;
}

export async function toggleSchedule(vehicleId: string, catalogId: string, enabled: boolean): Promise<{ error?: string }> {
  const ctx = await getContext();
  const vehicle = await getVehicleOr404(ctx.supabase, vehicleId);
  const no = await accessError(ctx.supabase, vehicle.id, "manage", "Sem permissão para mudar o plano deste veículo.");
  if (no) return { error: no };
  // Chave secreta (o plano é gravado pelo servidor): só depois de o banco confirmar que a pessoa administra ESTE veículo.
  const { data, error } = await createAdminClient().from("maintenance_schedules").update({ is_enabled: enabled }).eq("vehicle_id", vehicle.id).eq("catalog_id", catalogId).select("id");
  if (error) return { error: dbErrorMessage(error.message) };
  if (data.length === 0) return { error: "Este item não está mais no plano. Atualize a página." };
  revalidatePath(`/app/veiculos/${vehicle.id}`);
  return {};
}

export async function saveSpecs(vehicleId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await getContext();
  const vehicle = await getVehicleOr404(ctx.supabase, vehicleId);
  const no = await accessError(ctx.supabase, vehicle.id, "manage", "Sem permissão.");
  if (no) return { error: no };
  const parsed = specsSchema.safeParse(Object.fromEntries(form.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { error } = await ctx.supabase.from("vehicle_specifications").upsert(
    { ...parsed.data, vehicle_id: vehicle.id, source_type: "user_defined", confidence: "low", updated_by: ctx.user.id },
    { onConflict: "vehicle_id" },
  );
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath(`/app/veiculos/${vehicle.id}`);
  return { ok: "Especificações salvas." };
}

export async function uploadDocument(vehicleId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await getContext();
  const vehicle = await getVehicleOr404(ctx.supabase, vehicleId);
  const no = await accessError(ctx.supabase, vehicle.id, "log", "Sem permissão.");
  if (no) return { error: no };
  const up = await receiveUploads(form);
  if (up.error) return { error: up.error };
  const original = form.get("file");
  if (!(original instanceof File) || original.size === 0) return { error: "Selecione um arquivo." };
  const invalid = validateUpload(original);
  if (invalid) return { error: invalid };
  const file = await withoutPhotoMetadata(original);
  if (!file) return { error: `${original.name}: ${PHOTO_UNREADABLE}` };
  const title = String(form.get("title") ?? "").trim() || file.name;
  const docType = String(form.get("doc_type") ?? "other") as DocumentType;
  const expires = String(form.get("expires_at") ?? "") || null;
  const path = storagePath(vehicle.org_id, vehicle.id, file.name);
  const { error } = await ctx.supabase.from("vehicle_documents").insert({
    vehicle_id: vehicle.id, org_id: vehicle.org_id, doc_type: docType, title: title.slice(0, 160),
    storage_path: path, mime_type: file.type, size_bytes: file.size, expires_at: expires, uploaded_by: ctx.user.id,
  });
  if (error) { await up.keep(); return { error: dbErrorMessage(error.message) }; }
  const upErr = await uploadToStorage(ctx.supabase, path, file);
  if (upErr) {
    await createAdminClient().from("vehicle_documents").delete().eq("storage_path", path);
    return { error: "Falha ao enviar o arquivo. Tente novamente." };
  }
  revalidatePath(`/app/veiculos/${vehicle.id}`);
  return { ok: "Documento enviado." };
}

export async function deleteDocument(vehicleId: string, documentId: string): Promise<ActionState> {
  const ctx = await getContext();
  const vehicle = await getVehicleOr404(ctx.supabase, vehicleId);
  const { data: doc } = await ctx.supabase.from("vehicle_documents").select("id, storage_path").eq("id", documentId).eq("vehicle_id", vehicle.id).maybeSingle();
  if (!doc) return { error: "Documento não encontrado. Recarregue a página." };
  const { data: gone, error } = await ctx.supabase.from("vehicle_documents").delete().eq("id", doc.id).select("id");
  if (error) return { error: dbErrorMessage(error.message) };
  if (!gone?.length) return { error: "Você não tem permissão para excluir este documento." };
  // Se o arquivo não sair agora, a tarefa diária apaga: ele já está na fila.
  await ctx.supabase.storage.from(BUCKET).remove([doc.storage_path]);
  revalidatePath(`/app/veiculos/${vehicle.id}`);
  return undefined;
}
