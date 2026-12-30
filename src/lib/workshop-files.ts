import type { SupabaseClient } from "@supabase/supabase-js";
import { withoutPhotoMetadata } from "@/lib/photo-privacy";
import { safeFileName, validateUpload } from "@/lib/validation";

/**
 * Arquivos do atendimento (conversa, agendamento, checklist, assinatura,
 * garantia, galeria). O acesso é decidido no banco por workshop_file_access().
 */
export const WORKSHOP_BUCKET = "workshop-files";
export type WorkshopFileKind = "chat" | "appointment" | "checklist" | "signature" | "warranty" | "gallery";

export function workshopFilePath(kind: WorkshopFileKind, ownerId: string, fileName: string): string {
  return `${kind}/${ownerId}/${crypto.randomUUID()}-${safeFileName(fileName).replace(/\.{2,}/g, ".").replace(/^[.-]+/, "")}`;
}

/** Arquivos realmente escolhidos em um campo (o navegador envia um vazio quando não há nenhum). */
export function pickedFiles(form: FormData, name: string): File[] {
  return form.getAll(name).filter((f): f is File => f instanceof File && f.size > 0);
}

export function validateFiles(files: File[], opts: { max: number; imagesOnly?: boolean }): string | null {
  if (files.length > opts.max) return `Envie no máximo ${opts.max} ${opts.max === 1 ? "arquivo" : "arquivos"}.`;
  for (const f of files) {
    const err = validateUpload(f);
    if (err) return err;
    if (opts.imagesOnly && !f.type.startsWith("image/")) return `Envie apenas fotos: ${f.name}.`;
  }
  return null;
}

/** Envia pelo cliente do usuário (RLS do Storage), sem a localização das fotos. Retorna o caminho ou null em caso de falha. */
export async function uploadWorkshopFile(supabase: SupabaseClient, kind: WorkshopFileKind, ownerId: string, file: File): Promise<string | null> {
  const clean = await withoutPhotoMetadata(file);
  if (!clean) {
    console.warn("[easycare] arquivo ilegível, não enviado");
    return null;
  }
  const path = workshopFilePath(kind, ownerId, file.name);
  const { error } = await supabase.storage.from(WORKSHOP_BUCKET).upload(path, clean, { contentType: clean.type, upsert: false });
  if (error) {
    console.warn("[easycare] arquivo não enviado:", error.message);
    return null;
  }
  return path;
}

export async function signWorkshopFiles(supabase: SupabaseClient, paths: (string | null | undefined)[], expiresIn = 3600): Promise<Map<string, string>> {
  const unique = [...new Set(paths.filter((p): p is string => Boolean(p)))];
  const out = new Map<string, string>();
  if (!unique.length) return out;
  const { data } = await supabase.storage.from(WORKSHOP_BUCKET).createSignedUrls(unique, expiresIn);
  for (const d of data ?? []) if (d.path && d.signedUrl) out.set(d.path, d.signedUrl);
  return out;
}
