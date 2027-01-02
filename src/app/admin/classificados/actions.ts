"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptField } from "@/lib/crypto";
import { dbErrorMessage } from "@/lib/validation";
import { notifyListingTeam, VERIFICATION_BUCKET } from "@/lib/listings-server";

type State = { error?: string; ok?: string } | undefined;
export interface SensitiveData { renavam: string; chassis: string; documentUrl: string | null }

/** Abre RENAVAM, chassi e documento. O banco registra a consulta na auditoria antes de devolver os dados cifrados. */
export async function openVerification(id: string): Promise<{ error?: string; data?: SensitiveData }> {
  const ctx = await requireStaff(["moderator", "admin"]);
  if (!z.uuid().safeParse(id).success) return { error: "Verificação inválida." };
  const { data, error } = await ctx.supabase.rpc("reveal_listing_verification", { p_verification: id }).single<{ renavam_cipher: string; chassis_cipher: string; document_path: string | null }>();
  if (error || !data) return { error: dbErrorMessage(error?.message) };
  // O apagamento por prazo limpa as cifras e o arquivo; em embarcação o RENAVAM sempre vem vazio.
  if (!data.renavam_cipher && !data.chassis_cipher && !data.document_path) return { error: "Os dados desta verificação já foram apagados pelo prazo de retenção de 90 dias." };
  let out: SensitiveData;
  try {
    out = { renavam: data.renavam_cipher && decryptField(data.renavam_cipher), chassis: data.chassis_cipher && decryptField(data.chassis_cipher), documentUrl: null };
  } catch {
    return { error: "Não foi possível decifrar. A chave DATA_ENCRYPTION_KEY está ausente ou é diferente da usada no envio." };
  }
  if (data.document_path) {
    // Bucket sem política para usuários: o servidor assina por 5 minutos, depois da checagem e da auditoria acima.
    const signed = await createAdminClient().storage.from(VERIFICATION_BUCKET).createSignedUrl(data.document_path, 300);
    out.documentUrl = signed.data?.signedUrl ?? null;
  }
  return { data: out };
}

export async function decideVerification(_: State, form: FormData): Promise<State> {
  const ctx = await requireStaff(["moderator", "admin"]);
  const p = z.object({ id: z.uuid(), decision: z.enum(["approve", "reject"]), notes: z.string().trim().max(1000) })
    .safeParse({ id: form.get("id"), decision: form.get("decision"), notes: form.get("notes") ?? "" });
  if (!p.success) return { error: "Escolha aprovar ou recusar." };
  const approve = p.data.decision === "approve";
  if (!approve && p.data.notes.length < 5) return { error: "Escreva o motivo da recusa (mínimo 5 letras). O vendedor recebe este texto." };
  const { data, error } = await ctx.supabase.rpc("review_listing_verification", { p_verification: p.data.id, p_approve: approve, p_notes: p.data.notes || null });
  if (error) return { error: dbErrorMessage(error.message) };
  if (typeof data === "string") {
    await notifyListingTeam(data, approve
      ? { kind: "system", title: "Seu anúncio está no ar", body: "Os documentos foram analisados e o anúncio foi publicado." }
      : { kind: "system", title: "A análise dos documentos foi recusada", body: p.data.notes.slice(0, 300) });
  }
  revalidatePath("/admin/classificados");
  return { ok: approve ? "Aprovado. O anúncio foi publicado." : "Recusado. O vendedor foi avisado." };
}

export async function removeListing(_: State, form: FormData): Promise<State> {
  const ctx = await requireStaff(["moderator", "admin"]);
  const p = z.object({ id: z.uuid(), reason: z.string().trim().min(5, "Escreva o motivo (mínimo 5 letras). O vendedor recebe este texto.").max(1000) })
    .safeParse({ id: form.get("id"), reason: form.get("reason") ?? "" });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Dados inválidos." };
  const { error } = await ctx.supabase.rpc("moderate_remove_listing", { p_listing: p.data.id, p_reason: p.data.reason });
  if (error) return { error: dbErrorMessage(error.message) };
  await notifyListingTeam(p.data.id, { kind: "system", title: "Seu anúncio foi removido pela equipe", body: p.data.reason.slice(0, 300) });
  revalidatePath("/admin/classificados");
  revalidatePath("/admin/moderacao");
  return { ok: "Anúncio removido e vendedor avisado." };
}
