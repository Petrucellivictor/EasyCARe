"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canManage, getContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { encryptField } from "@/lib/crypto";
import { dbErrorMessage } from "@/lib/validation";
import { IMAGE_EXT, isPdf, sniffImage, stripImageMetadata } from "@/lib/listings-images";
import {
  isUuid, listingSchema, MAX_PHOTO_BYTES, MAX_VERIFICATION_DOC_BYTES, messageSchema, parseContact, reportSchema, verificationSchema, watercraftVerificationSchema, type ListingContact,
} from "@/lib/listings";
import { isWatercraft } from "@/lib/usage";
import type { VehicleType } from "@/lib/types";
import { receiveUploads } from "@/lib/uploads";
import { listingFilePath, notifyListingTeam, PHOTO_BUCKET, VERIFICATION_BUCKET, verificationAvailable } from "@/lib/listings-server";

export type ListingState = { error?: string; ok?: string; fieldErrors?: Record<string, string> } | undefined;
const LOST = "Anúncio não encontrado ou sem permissão.";
const manageUrl = (id: string) => `/app/classificados/meus/${id}`;
/** Mensagem no topo e em cada campo, pelo `name` do formulário. */
const listingErrors = (e: z.ZodError) => ({
  error: firstIssue(e), fieldErrors: Object.fromEntries([...e.issues].reverse().map((i) => [i.path[0] === "price_cents" ? "price" : String(i.path[0] ?? "form"), i.message])),
});
const firstIssue = (e: z.ZodError) => e.issues[0]?.message ?? "Dados inválidos.";

function listingInput(form: FormData) {
  return listingSchema.safeParse(Object.fromEntries([
    "title", "description", "condition", "city", "state", "contact_name", "contact_phone", "contact_email", "contact_whatsapp", "show_maintenance_history",
  ].map((k) => [k, form.get(k)]).concat([["price_cents", form.get("price")]])));
}

// ---------- Vendedor ----------
const IN_REVIEW = "O anúncio está em análise e só aparece na busca depois da aprovação.";

export async function createListing(_: ListingState, form: FormData): Promise<ListingState> {
  const ctx = await getContext();
  if (!canManage(ctx.role)) return { error: "Seu papel nesta conta não permite anunciar veículos." };
  const vehicle = form.get("vehicle_id");
  if (!isUuid(vehicle)) return { error: "Escolha o veículo da garagem." };
  const p = listingInput(form);
  if (!p.success) return listingErrors(p.error);
  // O banco define a conta, o vendedor e o estado inicial (rascunho), e registra o consentimento do histórico.
  const { data, error } = await ctx.supabase.from("vehicle_listings")
    .insert({ ...p.data, vehicle_id: vehicle, org_id: ctx.org.id, seller_id: ctx.user.id }).select("id").single<{ id: string }>();
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath("/app/classificados");
  redirect(`${manageUrl(data.id)}?novo=1`);
}

export async function updateListing(id: string, _: ListingState, form: FormData): Promise<ListingState> {
  const ctx = await getContext();
  const p = listingInput(form);
  if (!p.success) return listingErrors(p.error);
  const { data, error } = await ctx.supabase.from("vehicle_listings").update(p.data).eq("id", id).select("id, title, status, is_verified");
  if (error) return { error: dbErrorMessage(error.message) };
  if (!data?.length) return { error: LOST };
  revalidatePath(manageUrl(id));
  revalidatePath("/app/classificados");
  return { ok: data[0].status === "pending_verification" ? `Anúncio salvo. ${IN_REVIEW}` : "Anúncio salvo." };
}

export async function setListingStatus(id: string, status: "published" | "paused" | "sold" | "removed"): Promise<ListingState> {
  const ctx = await getContext();
  const p = z.object({ id: z.uuid(), status: z.enum(["published", "paused", "sold", "removed"]) }).safeParse({ id, status });
  if (!p.success) return { error: "Dados inválidos." };
  const { data, error } = await ctx.supabase.from("vehicle_listings").update({ status: p.data.status }).eq("id", p.data.id).select("id");
  if (error) return { error: dbErrorMessage(error.message) };
  if (!data?.length) return { error: LOST };
  revalidatePath(manageUrl(id));
  revalidatePath("/app/classificados");
  return { ok: { published: "Anúncio publicado de novo.", paused: "Anúncio pausado. Ele não aparece mais na busca.", sold: "Anúncio marcado como vendido.", removed: "Anúncio removido." }[p.data.status] };
}

export async function addPhoto(id: string, form: FormData): Promise<ListingState> {
  const ctx = await getContext();
  const up = await receiveUploads(form);
  if (up.error) return { error: up.error };
  const file = form.get("photo");
  if (!isUuid(id) || !(file instanceof File) || file.size === 0) return { error: "Escolha uma foto." };
  if (file.size > MAX_PHOTO_BYTES) return { error: "Foto acima de 8 MB." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniffImage(bytes);
  if (!mime) return { error: "Formato não aceito. Use JPG, PNG ou WEBP." };
  const clean = stripImageMetadata(bytes, mime);
  if (!clean) return { error: "Não foi possível ler esta foto. O arquivo pode estar corrompido." };
  const path = listingFilePath(id, IMAGE_EXT[mime]);
  const { error: upErr } = await ctx.supabase.storage.from(PHOTO_BUCKET).upload(path, new Blob([clean], { type: mime }), { contentType: mime, upsert: false });
  if (upErr) return { error: /row-level|policy|unauthorized/i.test(upErr.message) ? LOST : "Falha ao enviar a foto. Tente novamente." };
  const { error } = await ctx.supabase.from("listing_photos").insert({ listing_id: id, storage_path: path, mime_type: mime, size_bytes: clean.length });
  if (error) {
    await ctx.supabase.storage.from(PHOTO_BUCKET).remove([path]);
    return { error: dbErrorMessage(error.message) };
  }
  // Foto nova em anúncio publicado: o banco tira o selo e devolve para análise.
  const { data: after } = await ctx.supabase.from("vehicle_listings").select("status").eq("id", id).maybeSingle<{ status: string }>();
  revalidatePath(manageUrl(id));
  return { ok: after?.status === "pending_verification" ? `Foto enviada. ${IN_REVIEW}` : "Foto enviada." };
}

export async function deletePhoto(id: string, photoId: string): Promise<ListingState> {
  const ctx = await getContext();
  const { data, error } = await ctx.supabase.from("listing_photos").delete().eq("id", photoId).eq("listing_id", id).select("storage_path");
  if (error) return { error: dbErrorMessage(error.message) };
  const path = (data as { storage_path: string }[] | null)?.[0]?.storage_path;
  if (!path) return { error: "Foto não encontrada." };
  await ctx.supabase.storage.from(PHOTO_BUCKET).remove([path]);
  revalidatePath(manageUrl(id));
  return { ok: "Foto excluída." };
}

export async function reorderPhotos(id: string, ids: string[]): Promise<ListingState> {
  const ctx = await getContext();
  const p = z.array(z.uuid()).min(1).max(12).safeParse(ids);
  if (!p.success) return { error: "Ordem inválida." };
  const { error } = await ctx.supabase.rpc("reorder_listing_photos", { p_listing: id, p_ids: p.data });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath(manageUrl(id));
  return { ok: "Ordem salva." };
}

/** Envia para análise. RENAVAM e chassi são cifrados aqui e nunca voltam para o vendedor. */
export async function submitVerification(id: string, _: ListingState, form: FormData): Promise<ListingState> {
  const ctx = await getContext();
  if (!isUuid(id)) return { error: LOST };
  if (!verificationAvailable()) return { error: "A verificação está indisponível neste ambiente: falta configurar a chave de criptografia." };
  const { data: row } = await ctx.supabase.from("vehicle_listings").select("vehicles(vehicle_type)").eq("id", id).maybeSingle<{ vehicles: { vehicle_type: VehicleType } | null }>();
  if (!row?.vehicles) return { error: LOST };
  const water = isWatercraft(row.vehicles.vehicle_type);
  // Embarcação não tem RENAVAM; o banco repete esta regra.
  let ids: { renavam: string; chassis: string };
  if (water) {
    const p = watercraftVerificationSchema.safeParse({ hull_number: form.get("hull_number") });
    if (!p.success) return { error: firstIssue(p.error) };
    ids = { renavam: "", chassis: p.data.hull_number };
  } else {
    const p = verificationSchema.safeParse({ renavam: form.get("renavam"), chassis: form.get("chassis") });
    if (!p.success) return { error: firstIssue(p.error) };
    ids = p.data;
  }
  if (form.get("declaration") !== "on") return { error: "Confirme a declaração para enviar." };
  const up = await receiveUploads(form);
  if (up.error) return { error: up.error };
  const file = form.get("document");
  if (!(file instanceof File) || file.size === 0) return { error: water ? "Envie o título de inscrição da embarcação (TIE ou TIEM)." : "Envie o documento do veículo (CRLV-e ou CRV)." };
  if (file.size > MAX_VERIFICATION_DOC_BYTES) return { error: "Documento acima de 10 MB." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = isPdf(bytes) ? "application/pdf" : sniffImage(bytes);
  if (!mime) return { error: "Formato não aceito. Envie o documento em PDF, JPG, PNG ou WEBP." };

  const { data: allowed } = await ctx.supabase.rpc("can_manage_listing", { p_listing: id });
  if (allowed !== true) return { error: LOST };
  // O bucket de verificação não tem política para usuários: o servidor grava depois de conferir o acesso acima.
  const store = createAdminClient().storage.from(VERIFICATION_BUCKET);
  const path = listingFilePath(id, mime === "application/pdf" ? "pdf" : IMAGE_EXT[mime]);
  const { error: upErr } = await store.upload(path, new Blob([bytes], { type: mime }), { contentType: mime, upsert: false });
  if (upErr) { await up.keep(); return { error: "Falha ao enviar o documento. Tente novamente." }; }
  const { error } = await ctx.supabase.rpc("submit_listing_verification", {
    p_listing: id, p_renavam_cipher: ids.renavam && encryptField(ids.renavam), p_chassis_cipher: ids.chassis && encryptField(ids.chassis), p_document_path: path,
  });
  if (error) {
    await Promise.all([store.remove([path]), up.keep()]);
    return { error: dbErrorMessage(error.message) };
  }
  revalidatePath(manageUrl(id));
  revalidatePath("/admin/classificados");
  return { ok: "Verificação enviada. Você recebe um aviso quando a equipe decidir." };
}

export async function markMessagesRead(id: string): Promise<ListingState> {
  const ctx = await getContext();
  const { error } = await ctx.supabase.from("listing_messages").update({ read_at: new Date().toISOString() }).eq("listing_id", id).is("read_at", null);
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath(manageUrl(id));
  return { ok: "Mensagens marcadas como lidas." };
}

// ---------- Interessado ----------

export async function setFavorite(id: string, on: boolean): Promise<ListingState> {
  const ctx = await getContext();
  if (!isUuid(id)) return { error: LOST };
  const { error } = on
    ? await ctx.supabase.from("listing_favorites").insert({ user_id: ctx.user.id, listing_id: id })
    : await ctx.supabase.from("listing_favorites").delete().eq("user_id", ctx.user.id).eq("listing_id", id);
  if (error && error.code !== "23505") return { error: dbErrorMessage(error.message) };
  revalidatePath("/app/classificados");
  return { ok: on ? "Salvo nos favoritos." : "Retirado dos favoritos." };
}

/** Limpa os favoritos cujo anúncio saiu do ar. */
export async function clearUnavailableFavorites(): Promise<{ error?: string } | undefined> {
  const failed = { error: "Não foi possível tirar os anúncios da lista. Tente de novo." };
  const ctx = await getContext();
  const { data: favs, error: unread } = await ctx.supabase.from("listing_favorites").select("listing_id").limit(200);
  if (unread) return failed;
  const ids = ((favs ?? []) as { listing_id: string }[]).map((f) => f.listing_id);
  const alive = new Set<string>();
  for (let i = 0; i < ids.length; i += 48) {
    const { data, error } = await ctx.supabase.rpc("search_listings", { p_ids: ids.slice(i, i + 48), p_limit: 48 });
    if (error) return failed;
    for (const r of (data ?? []) as { id: string }[]) alive.add(r.id);
  }
  const gone = ids.filter((i) => !alive.has(i));
  if (gone.length && (await ctx.supabase.from("listing_favorites").delete().eq("user_id", ctx.user.id).in("listing_id", gone)).error) return failed;
  revalidatePath("/app/classificados");
  return undefined;
}

export async function revealContact(id: string): Promise<{ error?: string; contact?: ListingContact }> {
  const ctx = await getContext();
  if (!isUuid(id)) return { error: LOST };
  const { data, error } = await ctx.supabase.rpc("reveal_listing_contact", { p_listing: id });
  if (error) return { error: dbErrorMessage(error.message) };
  const contact = parseContact(data);
  return contact ? { contact } : { error: "Não foi possível abrir o contato." };
}

export async function sendListingMessage(id: string, _: ListingState, form: FormData): Promise<ListingState> {
  const ctx = await getContext();
  if (!isUuid(id)) return { error: LOST };
  const p = messageSchema.safeParse({ name: form.get("name") ?? "", reply_contact: form.get("reply_contact") ?? "", body: form.get("body") ?? "" });
  if (!p.success) return { error: firstIssue(p.error) };
  const { error } = await ctx.supabase.rpc("send_listing_message", { p_listing: id, p_name: p.data.name, p_reply_contact: p.data.reply_contact, p_body: p.data.body });
  if (error) return { error: dbErrorMessage(error.message) };
  await notifyListingTeam(id, { kind: "chat", title: `Mensagem de ${p.data.name} sobre o seu anúncio`, body: p.data.body.slice(0, 200), link: `${manageUrl(id)}#mensagens` });
  return { ok: "Mensagem enviada. A resposta chega pelo contato que você informou." };
}

export async function reportListing(id: string, _: ListingState, form: FormData): Promise<ListingState> {
  const ctx = await getContext();
  if (!isUuid(id)) return { error: LOST };
  const p = reportSchema.safeParse({ kind: form.get("kind"), reason: form.get("reason") ?? "" });
  if (!p.success) return { error: firstIssue(p.error) };
  const { error } = await ctx.supabase.from("listing_reports").insert({ listing_id: id, reporter_id: ctx.user.id, ...p.data });
  if (error) return { error: dbErrorMessage(error.message) };
  revalidatePath("/admin/moderacao");
  return { ok: "Denúncia enviada. A equipe do EasyCARe vai analisar. O vendedor não sabe quem denunciou." };
}
