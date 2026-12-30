import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { integrations, serverEnv } from "@/lib/env";
import { runDeadlinesJob, runMaintenanceJob } from "@/lib/notifications/dispatch";
import { runDriverLicensesJob } from "@/lib/notifications/fleet-jobs";
import { cancelSuperseded, reconcileIntents } from "@/lib/payments/billing";
import { purgeClosedVerifications } from "@/lib/listings-server";
import { removeOrphanFiles } from "@/lib/storage-cleanup";
import { purgeUploadInbox } from "@/lib/uploads";
import { runAppointmentRemindersJob, runWarrantiesJob } from "@/lib/notifications/workshop-jobs";

export const maxDuration = 300;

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
 * 90 dias, além dos arquivos cujas linhas foram excluídas e das
 * sobras de envio direto com mais de 24 horas.
 * Uma tarefa que falha não impede as outras; nesse caso a resposta é 500.
 * Agendada pelo Vercel Cron (vercel.json) ou pelo pg_cron do Supabase, com
 * o cabeçalho Authorization: Bearer $CRON_SECRET.
 */
export async function GET(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const admin = createAdminClient();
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
    ["verification_purge", () => purgeClosedVerifications(admin)],
    ["storage_cleanup", () => removeOrphanFiles(admin)],
    ["upload_inbox", () => purgeUploadInbox(admin)],
  ];
  const report: Record<string, unknown> = {};
  let failed = false;
  for (const [name, run] of jobs) {
    try {
      report[name] = await run();
    } catch (e) {
      failed = true;
      report[name] = { error: "failed" };
      console.error(`[easycare] tarefa diária ${name} falhou:`, e instanceof Error ? e.message : e);
    }
  }
  console.info("[easycare] tarefas diárias", report);
  return NextResponse.json(report, { status: failed ? 500 : 200 });
}
