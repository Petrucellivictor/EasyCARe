import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { serverEnv } from "@/lib/env";
import { runDeadlinesJob, runMaintenanceJob } from "@/lib/notifications/dispatch";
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
 * agendamentos do dia seguinte e as garantias perto de vencer.
 * Agendada pelo Vercel Cron (vercel.json) ou pelo pg_cron do Supabase, com
 * o cabeçalho Authorization: Bearer $CRON_SECRET.
 */
export async function GET(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const admin = createAdminClient();
  const maintenance = await runMaintenanceJob(admin);
  const deadlines = await runDeadlinesJob(admin);
  const appointments = await runAppointmentRemindersJob(admin);
  const warranties = await runWarrantiesJob(admin);
  console.info("[easycare] cron manutenção", maintenance, "prazos", deadlines, "agendamentos", appointments, "garantias", warranties);
  return NextResponse.json({ maintenance, deadlines, appointments, warranties });
}
