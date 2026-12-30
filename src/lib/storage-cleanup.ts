import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Apaga do Storage os arquivos cujas linhas foram excluídas. O banco coloca cada
 * arquivo na fila e só libera os que ninguém mais usa e que esperam há uma hora.
 * Se a remoção falhar, a fila continua e a tarefa tenta de novo no dia seguinte.
 */
export async function removeOrphanFiles(admin: SupabaseClient) {
  const { data, error } = await admin.rpc("storage_deletions_due", { p_limit: 500 });
  if (error) throw new Error(error.message);
  const byBucket = new Map<string, { id: number; path: string }[]>();
  for (const r of (data ?? []) as { id: number; bucket: string; path: string }[]) {
    byBucket.set(r.bucket, [...(byBucket.get(r.bucket) ?? []), r]);
  }
  let removed = 0;
  for (const [bucket, rows] of byBucket) {
    const { error: rm } = await admin.storage.from(bucket).remove(rows.map((r) => r.path));
    if (rm) throw new Error(rm.message);
    const { error: del } = await admin.from("storage_deletions").delete().in("id", rows.map((r) => r.id));
    if (del) throw new Error(del.message);
    removed += rows.length;
  }
  return { removed };
}
