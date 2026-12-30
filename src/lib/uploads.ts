import "server-only";
import { after } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { UPLOAD_REF_FIELD } from "@/lib/upload-limits";
import { dbErrorMessage } from "@/lib/validation";

/** Bucket de passagem: o navegador envia por URL assinada e só o servidor lê (DT-022). */
export const INBOX_BUCKET = "upload-inbox";
const refSchema = z.object({ field: z.string().min(1).max(80), id: z.uuid(), name: z.string().min(1).max(255) });
type Ref = z.infer<typeof refSchema>;

export interface Received {
  error?: string;
  /** Chame antes de devolver um erro que aconteceu ANTES de guardar os arquivos: a pessoa corrige e reenvia sem mandar tudo de novo. */
  keep: () => Promise<void>;
}

function parseRefs(form: FormData): Ref[] | null {
  const out: Ref[] = [];
  for (const raw of form.getAll(UPLOAD_REF_FIELD)) {
    try {
      const p = refSchema.safeParse(JSON.parse(String(raw)));
      if (!p.success) return null;
      out.push(p.data);
    } catch {
      return null;
    }
  }
  return out;
}

/**
 * Troca, no próprio FormData, as referências de envio direto pelos arquivos. Chame depois de conferir a pessoa
 * e os campos. Cada referência vale uma vez e só para quem enviou (take_uploads no banco). O conteúdo continua
 * suspeito: valide e retire os metadados como em qualquer arquivo. No fim da resposta, a passagem é apagada.
 */
export async function receiveUploads(form: FormData): Promise<Received> {
  const refs = parseRefs(form);
  form.delete(UPLOAD_REF_FIELD);
  const nothing = { keep: async () => {} };
  if (!refs) return { ...nothing, error: dbErrorMessage("UPLOAD_NOT_AVAILABLE") };
  if (!refs.length) return nothing;

  const { data, error } = await (await createClient()).rpc("take_uploads", { p_ids: refs.map((r) => r.id) });
  if (error) return { ...nothing, error: dbErrorMessage(error.message) };
  const taken = new Map(((data ?? []) as { id: string; path: string; mime_type: string; size_bytes: number }[]).map((t) => [t.id, t]));
  const admin = createAdminClient();
  const inbox = admin.storage.from(INBOX_BUCKET);

  let kept = false;
  const keep = async () => {
    const { error: e } = await admin.rpc("release_uploads", { p_ids: refs.map((r) => r.id) });
    if (e) console.warn("[easycare] referência de envio não liberada:", e.message);
    else kept = true;
  };
  after(async () => {
    if (kept) return;
    // Se falhar, a tarefa diária apaga.
    const { error: e } = await inbox.remove([...taken.values()].map((t) => t.path));
    if (e) console.warn("[easycare] arquivo em passagem não apagado:", e.message);
  });

  const files = await Promise.all(refs.map(async (r) => {
    const t = taken.get(r.id)!;
    const { data: blob } = await inbox.download(t.path);
    if (!blob) return { problem: `${r.name}: o arquivo não chegou inteiro. Envie de novo.` };
    // O tamanho conferido e contado no limite foi o declarado.
    if (blob.size !== t.size_bytes) return { problem: `${r.name}: o arquivo recebido é diferente do escolhido. Escolha de novo.`, mismatch: true };
    return { field: r.field, file: new File([blob], r.name, { type: t.mime_type }) };
  }));
  const bad = files.find((f) => f.problem);
  if (bad) {
    if (!files.some((f) => f.mismatch)) await keep(); // os que chegaram não precisam ir de novo
    return { ...nothing, error: bad.problem };
  }
  for (const f of files) if (f.file) form.append(f.field, f.file);
  return { keep };
}

/** Tarefa diária: apaga da passagem o que tem mais de 24 horas e as autorizações antigas. */
export async function purgeUploadInbox(admin: ReturnType<typeof createAdminClient>) {
  let removed = 0;
  for (let round = 0; round < 20; round++) {
    const { data, error } = await admin.rpc("upload_inbox_stale", { p_limit: 500 });
    if (error) throw new Error(error.message);
    const paths = ((data ?? []) as { path: string }[]).map((r) => r.path);
    if (!paths.length) break;
    const { error: rm } = await admin.storage.from(INBOX_BUCKET).remove(paths);
    if (rm) throw new Error(rm.message);
    removed += paths.length;
  }
  // O limite por pessoa olha 24 horas; depois de 48 a autorização não serve para nada.
  const { error } = await admin.from("upload_tickets").delete().lt("created_at", new Date(Date.now() - 48 * 3600_000).toISOString());
  if (error) throw new Error(error.message);
  return { removed };
}
