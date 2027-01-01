import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatDateTime, plural } from "@/lib/format";
import type { CheckItem } from "@/lib/setup/checks.mjs";

/** Registro da tarefa diária em job_runs: só contagens, nunca id, nome ou mensagem de erro. */
export interface TaskSummary { ok: boolean; errors: number; counts: Record<string, number> }
export type RunTasks = Record<string, TaskSummary>;
export interface JobRun { started_at: string; finished_at: string | null; ok: boolean; tasks: RunTasks }

const KEEP_DAYS = 90;
const MAX_AGE_HOURS = 26; // um dia e a folga do agendador

export const TASK_LABEL: Record<string, string> = {
  maintenance: "avisos de manutenção", deadlines: "avisos de prazos", appointments: "lembretes de agendamento", warranties: "avisos de garantia",
  licenses: "avisos de CNH", email_retries: "novo envio de e-mails que falharam", gateway_intents: "contratações sem resposta", gateway_cancellations: "cancelamentos no Asaas", canceled_plans: "planos cancelados",
  refund_checks: "conferência de devoluções", verification_purge: "limpeza de documentos de anúncios", storage_cleanup: "limpeza de arquivos", upload_inbox: "limpeza de envios",
};

/** Erro do banco é objeto simples, não Error: sem isto o registro diria "[object Object]". */
export function errorText(e: unknown): string {
  return typeof e === "object" && e !== null && "message" in e ? String(e.message) : String(e);
}

export function taskErrors(result: unknown): unknown[] {
  return typeof result === "object" && result !== null && "errors" in result && Array.isArray(result.errors) ? result.errors : [];
}

export function taskSummary(result: unknown): TaskSummary {
  const errors = taskErrors(result).length;
  const counts = typeof result === "object" && result !== null
    ? Object.fromEntries(Object.entries(result).flatMap(([k, v]): [string, number][] =>
      k === "errors" ? [] : typeof v === "number" ? [[k, v]] : Array.isArray(v) ? [[k, v.length]] : []))
    : {};
  return { ok: errors === 0, errors, counts };
}

/** Registrar é acessório: qualquer falha aqui vai para o log e as tarefas seguem. */
async function quietly<T>(what: string, run: () => PromiseLike<{ data: T; error: unknown }>): Promise<T | null> {
  try {
    const { data, error } = await run();
    if (!error) return data;
    console.error(`[easycare] job_runs, ${what}:`, errorText(error));
  } catch (e) {
    console.error(`[easycare] job_runs, ${what}:`, errorText(e));
  }
  return null;
}

export async function startRun(admin: SupabaseClient): Promise<number | null> {
  const row = await quietly("início", () => admin.from("job_runs").insert({}).select("id").single<{ id: number }>());
  return row?.id ?? null;
}

export async function finishRun(admin: SupabaseClient, id: number | null, ok: boolean, tasks: RunTasks): Promise<void> {
  if (id !== null) await quietly("fim", () => admin.from("job_runs").update({ finished_at: new Date().toISOString(), ok, tasks }).eq("id", id));
  await quietly("limpeza", () => admin.from("job_runs").delete().lt("started_at", new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString()));
}

export function lastRunItem(last: JobRun | null, lastOkAt: string | null, now: number): CheckItem {
  const base = { group: "Tarefa diária", label: "Última execução" };
  const fix = "Na Vercel, abra Cron Jobs e veja o registro da última execução. Confira também CRON_SECRET.";
  if (!last) return { ...base, status: "fail", detail: "Nenhuma execução registrada. Avisos, cancelamentos e limpeza podem não estar rodando.", fix };
  const failed = Object.entries(last.tasks).filter(([, t]) => !t.ok).map(([k]) => TASK_LABEL[k] ?? k);
  const n = Object.keys(last.tasks).length;
  const done = last.ok ? `terminou bem, com ${n} ${plural(n, "tarefa", "tarefas")}`
    : !last.finished_at ? "não terminou" : `terminou com falha em: ${failed.join(", ") || "tarefa não identificada"}`;
  const detail = `Começou em ${formatDateTime(last.started_at)} e ${done}.`;
  if (!lastOkAt) return { ...base, status: "fail", detail: `${detail} Ainda não houve execução com sucesso.`, fix };
  if (now - Date.parse(lastOkAt) > MAX_AGE_HOURS * 3_600_000) {
    return { ...base, status: "fail", detail: `${detail} A última com sucesso foi em ${formatDateTime(lastOkAt)}, há mais de ${MAX_AGE_HOURS} horas.`, fix };
  }
  return last.ok ? { ...base, status: "ok", detail } : { ...base, status: "warn", detail: `${detail} A última com sucesso foi em ${formatDateTime(lastOkAt)}.`, fix };
}

/** Recebe a fábrica do cliente porque a chave secreta pode faltar justamente nesta tela. */
export async function readLastRun(client: () => SupabaseClient, now: number): Promise<CheckItem> {
  try {
    const admin = client();
    const latest = () => admin.from("job_runs").select("started_at, finished_at, ok, tasks").order("started_at", { ascending: false }).limit(1);
    const [last, success] = await Promise.all([latest().maybeSingle<JobRun>(), latest().eq("ok", true).maybeSingle<JobRun>()]);
    if (last.error ?? success.error) throw last.error ?? success.error;
    return lastRunItem(last.data, success.data?.started_at ?? null, now);
  } catch (e) {
    console.error("[easycare] job_runs, leitura:", errorText(e));
    return { group: "Tarefa diária", label: "Última execução", status: "fail", detail: "Não foi possível ler o registro das execuções.", fix: "Corrija os itens do Supabase acima e recarregue a página." };
  }
}
