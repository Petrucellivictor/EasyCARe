"use server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { serverEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { INBOX_BUCKET } from "@/lib/uploads";
import { dbErrorMessage } from "@/lib/validation";

export interface UploadRequest { mime: string; size: number; previous?: string }
export interface UploadTicket { id: string; /** null: o arquivo já chegou em uma tentativa anterior. */ url: string | null }

const schema = z.array(z.object({ mime: z.string().max(100), size: z.number().int(), previous: z.uuid().optional() })).min(1).max(40);

/**
 * Autoriza o envio direto dos arquivos de um formulário. O banco confere a pessoa (com duas etapas), o tipo, o
 * tamanho e os limites; só então o servidor assina cada URL, que grava em um caminho novo da própria pessoa e não regrava.
 */
export async function requestUploads(files: UploadRequest[]): Promise<{ tickets?: UploadTicket[]; error?: string }> {
  await requireUser();
  const p = schema.safeParse(files);
  if (!p.success) return { error: Array.isArray(files) && files.length > 40 ? "Envie no máximo 40 arquivos por vez." : "Arquivos inválidos. Escolha de novo." };
  if (!serverEnv.supabaseSecretKey) return { error: "O envio de arquivos grandes não está configurado neste ambiente. Envie arquivos que somem menos de 4 MB." };
  const { data, error } = await (await createClient()).rpc("request_uploads", { p_files: p.data });
  if (error) return { error: dbErrorMessage(error.message) };
  const inbox = createAdminClient().storage.from(INBOX_BUCKET);
  const tickets = await Promise.all(((data ?? []) as { id: string; path: string; sent: boolean }[]).map(async (t): Promise<UploadTicket | null> => {
    if (t.sent) return { id: t.id, url: null };
    const { data: signed, error: e } = await inbox.createSignedUploadUrl(t.path, { upsert: false });
    if (e) console.error("[easycare] URL de envio não assinada:", e.message);
    return signed && { id: t.id, url: signed.signedUrl };
  }));
  if (tickets.some((t) => !t)) return { error: "Não foi possível preparar o envio dos arquivos. Tente de novo." };
  return { tickets: tickets.filter((t) => t !== null) };
}
