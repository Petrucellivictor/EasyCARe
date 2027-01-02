import type { SupabaseClient } from "@supabase/supabase-js";
import { contentMatches, PHOTO_UNREADABLE, withoutPhotoMetadata } from "@/lib/photo-privacy";
import { safeFileName, validateUpload } from "@/lib/validation";
import { workshopFileHref } from "@/lib/workshop-links";

/**
 * Arquivos do atendimento (conversa, agendamento, checklist, assinatura,
 * garantia, galeria). O acesso é decidido no banco por workshop_file_access().
 */
export const WORKSHOP_BUCKET = "workshop-files";
export type WorkshopFileKind = "chat" | "appointment" | "checklist" | "order" | "signature" | "warranty" | "gallery";

export function workshopFilePath(kind: WorkshopFileKind, ownerId: string, fileName: string): string {
  return `${kind}/${ownerId}/${crypto.randomUUID()}-${safeFileName(fileName).replace(/\.{2,}/g, ".").replace(/^[.-]+/, "")}`;
}

/** Arquivos realmente escolhidos em um campo (o navegador envia um vazio quando não há nenhum). */
export function pickedFiles(form: FormData, name: string): File[] {
  return form.getAll(name).filter((f): f is File => f instanceof File && f.size > 0);
}

/** Quantidade, tipo, tamanho e conteúdo real de cada arquivo, antes de gravar qualquer coisa. */
export async function validateFiles(files: File[], opts: { max: number; imagesOnly?: boolean }): Promise<string | null> {
  if (files.length > opts.max) return `Envie no máximo ${opts.max} ${opts.max === 1 ? "arquivo" : "arquivos"}.`;
  for (const f of files) {
    const err = validateUpload(f);
    if (err) return err;
    if (opts.imagesOnly && !f.type.startsWith("image/")) return `Envie apenas fotos: ${f.name}.`;
    if (!(await contentMatches(f))) return `${f.name}: ${PHOTO_UNREADABLE}`;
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

/**
 * Endereço estável das fotos que a pessoa pode ver, para usar em <img>. A assinatura aqui só confere o acesso
 * em lote e é descartada: quem abre a imagem passa por /api/arquivos, que confere de novo e assina por 60 segundos.
 * Assim a página pode ficar aberta o dia todo, e link copiado não vale para mais ninguém.
 */
export async function workshopFileLinks(supabase: SupabaseClient, paths: (string | null | undefined)[]): Promise<Map<string, string>> {
  const unique = [...new Set(paths.filter((p): p is string => Boolean(p)))];
  const out = new Map<string, string>();
  if (!unique.length) return out;
  const { data } = await supabase.storage.from(WORKSHOP_BUCKET).createSignedUrls(unique, 60);
  for (const d of data ?? []) if (d.path && d.signedUrl) out.set(d.path, workshopFileHref(d.path));
  return out;
}
