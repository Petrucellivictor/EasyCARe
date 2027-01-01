import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { integrations, serverEnv } from "@/lib/env";
import { errorText, finishRun, startRun, taskErrors, taskSummary, type RunTasks } from "@/lib/job-runs";
import { runDeadlinesJob, runMaintenanceJob } from "@/lib/notifications/dispatch";
import { runDriverLicensesJob } from "@/lib/notifications/fleet-jobs";
import { runEmailRetriesJob } from "@/lib/notifications/email-retry";
import { cancelSuperseded, reconcileIntents } from "@/lib/payments/billing";
import { checkOpenRefunds } from "@/lib/payments/refunds";
import { purgeClosedVerifications } from "@/lib/listings-server";
import { removeOrphanFiles } from "@/lib/storage-cleanup";
import { purgeUploadInbox } from "@/lib/uploads";
import { runAppointmentRemindersJob, runWarrantiesJob } from "@/lib/notifications/workshop-jobs";

export const maxDuration = 300;
/** Depois disto nenhum e-mail é reenviado: sobra tempo para o último envio e para gravar o registro da execução. */
const RETRY_UNTIL_MS = 240_000;

function authorized(request: NextRequest) {
  const secret = serverEnv.cronSecret;
  const header = request.headers.get("authorization") ?? "";
  if (!secret) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Tarefa diária: recalcula previsões de todos os veículos e envia alertas
 * de manutenção e de prazos (licenciamento, IPVA, seguro...), lembra os
 * agendamentos do dia seguinte, as garantias e as CNHs perto de vencer e apaga
 * RENAVAM, chassi e documento de anúncios encerrados ou recusados há mais de
 * 90 dias, além dos arquivos cujas linhas foram excluídas e das sobras de envio direto
 * com mais de 24 horas. Também passa ao Gratuito os planos cancelados cujo período pago
 * terminou e confere as devoluções em aberto.
 * No fim, tenta de novo os e-mails de alerta que falharam em execuções anteriores.
 * Uma tarefa que falha, inteira ou em parte (`errors`), não impede as outras; nesse caso a resposta é 500.
 * Cada execução fica em job_runs, só com contagens, e aparece em /admin/configuracao.
 * Agendada pelo Vercel Cron (vercel.json) ou pelo pg_cron do Supabase, com
 * o cabeçalho Authorization: Bearer $CRON_SECRET.
 */
export async function GET(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const admin = createAdminClient();
  const startedMs = Date.now();
  const startedAt = new Date(startedMs).toISOString();
  const jobs: [string, () => Promise<unknown>][] = [
    ["maintenance", () => runMaintenanceJob(admin)],
    ["deadlines", () => runDeadlinesJob(admin)],
    ["appointments", () => runAppointmentRemindersJob(admin)],
    ["warranties", () => runWarrantiesJob(admin)],
    ["licenses", () => runDriverLicensesJob(admin)],
    // Antes dos cancelamentos: uma assinatura achada tarde pode já nascer trocada por outra.
    ["gateway_intents", async () => (integrations.payments ? reconcileIntents(admin) : { linked: [], open: 0 })],
    ["gateway_cancellations", async () => {
      const r = await cancelSuperseded(admin);
      if (r.pending) throw new Error(`Assinaturas trocadas ainda ativas no gateway: ${r.pending}`);
      return r;
    }],
    ["canceled_plans", async () => {
      const { data, error } = await admin.rpc("finish_canceled_subscriptions");
      if (error) throw new Error(error.message);
      return { ended: data as number };
    }],
    // Só confere no gateway pedidos feitos pela equipe. Nunca envia dinheiro.
    ["refund_checks", async () => (integrations.payments ? checkOpenRefunds(admin) : { open: 0, done: 0, failed: 0 })],
    ["verification_purge", () => purgeClosedVerifications(admin)],
    ["storage_cleanup", () => removeOrphanFiles(admin)],
    ["upload_inbox", () => purgeUploadInbox(admin)],
    // Por último e com hora para parar: não pode tomar o tempo dos cancelamentos e das limpezas. Também precisa vir depois
    // dos avisos do dia, porque os substituídos por um mais novo já estão como lidos e não saem.
    ["email_retries", () => runEmailRetriesJob(admin, startedAt, startedMs + RETRY_UNTIL_MS)],
  ];
  const runId = await startRun(admin);
  const report: Record<string, unknown> = {};
  const tasks: RunTasks = {};
  let failed = false;
  for (const [name, run] of jobs) {
    try {
      const result = await run();
      const errors = taskErrors(result);
      report[name] = result;
      tasks[name] = taskSummary(result);
      if (errors.length) {
        failed = true;
        console.error(`[easycare] tarefa diária ${name}: ${errors.length} falha(s)`, errors.slice(0, 20));
      }
    } catch (e) {
      failed = true;
      report[name] = { error: "failed" };
      tasks[name] = { ok: false, errors: 1, counts: {} };
      console.error(`[easycare] tarefa diária ${name} falhou:`, errorText(e));
    }
  }
  await finishRun(admin, runId, !failed, tasks);
  console.info("[easycare] tarefas diárias", report);
  return NextResponse.json(report, { status: failed ? 500 : 200 });
}
