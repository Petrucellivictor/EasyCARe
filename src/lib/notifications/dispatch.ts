import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mustData } from "@/lib/db-result";
import { fetchAll } from "@/lib/paginate";
import { errorText } from "@/lib/job-runs";
import { recomputeVehicleSchedules } from "@/lib/maintenance/service";
import { buildMaintenanceMessage, dedupeKey, notificationTrigger, prefsFor, DEFAULT_PREFS, type NotificationPrefs } from "@/lib/maintenance/notifications";
import { alreadySent } from "./dedupe";
import { sendEmail, sendPush } from "./channels";
import { alertNames, type AlertNames } from "./alert-names";
import { integrations } from "@/lib/env";
import { todayIso, vehicleLabel } from "@/lib/format";
import { usageUnit } from "@/lib/usage";
import { deadlineDedupeKey, deadlineMessage, deadlineStatus, deadlineTrigger } from "@/lib/deadlines";

interface Prefs { user_id: string; in_app: boolean; email: boolean; push: boolean; days_before: number[]; km_before: number[]; overdue_repeat_days: number }

/**
 * Job diário: recalcula previsões e cria notificações (sem duplicar) para os
 * membros com papel de gestão/motorista de cada organização dona do veículo.
 * O banco marca como lido o aviso anterior do mesmo item (trg_notification_replace).
 */
export async function runMaintenanceJob(admin: SupabaseClient, opts: { batchSize?: number } = {}) {
  const batch = opts.batchSize ?? 200;
  const summary = { vehicles: 0, notifications: 0, emails: 0, pushes: 0, skipped: 0, errors: [] as string[] };
  const names = alertNames(admin);
  for (let from = 0; ; from += batch) {
    const { data: vehicles, error } = await admin
      .from("vehicles").select("id, org_id").is("archived_at", null).order("id").range(from, from + batch - 1);
    if (error) throw error;
    if (!vehicles?.length) break;
    for (const v of vehicles as { id: string; org_id: string }[]) {
      try {
        const r = await processVehicle(admin, v.id, v.org_id, names);
        summary.vehicles++;
        summary.notifications += r.created;
        summary.emails += r.emails;
        summary.pushes += r.pushes;
        summary.skipped += r.skipped;
        summary.errors.push(...r.errors);
      } catch (e) {
        summary.errors.push(`${v.id}: ${errorText(e)}`);
      }
    }
    if (vehicles.length < batch) break;
  }
  return summary;
}

async function processVehicle(admin: SupabaseClient, vehicleId: string, orgId: string, names: AlertNames) {
  const { vehicle, items } = await recomputeVehicleSchedules(admin, vehicleId);
  const out = { created: 0, emails: 0, pushes: 0, skipped: 0, errors: [] as string[] };
  const due = items.filter((i) => i.isEnabled && i.forecast.cycleKey);
  if (!due.length) return out;

  const members = mustData(await admin.from("organization_members").select("user_id").eq("org_id", orgId).in("role", ["owner", "admin", "manager", "driver"]), "membros da conta");
  const userIds = members.map((m: { user_id: string }) => m.user_id);
  if (!userIds.length) return out;
  // Sem esta checagem, uma falha mandaria e-mail a quem desligou os avisos.
  const prefsRows = mustData(await admin.from("notification_preferences").select("*").in("user_id", userIds), "preferências de aviso");
  const prefsByUser = new Map((prefsRows as Prefs[]).map((p) => [p.user_id, p]));
  const schedules = mustData(await admin.from("maintenance_schedules").select("id, catalog_id").eq("vehicle_id", vehicleId), "itens do plano");
  const scheduleId = new Map(schedules.map((s: { id: string; catalog_id: string }) => [s.catalog_id, s.id]));

  const name = (await names(orgId)).get(vehicleId) ?? vehicleLabel(vehicle);
  for (const userId of userIds) {
    const p = prefsByUser.get(userId);
    const prefs: NotificationPrefs = p ? { daysBefore: p.days_before, kmBefore: p.km_before, overdueRepeatDays: p.overdue_repeat_days } : DEFAULT_PREFS;
    for (const item of due) {
      const trigger = notificationTrigger(item.forecast, prefsFor(prefs, usageUnit(vehicle.vehicle_type)));
      const sid = scheduleId.get(item.catalog.id);
      if (!trigger || !sid || !item.forecast.cycleKey) continue;
      const msg = buildMaintenanceMessage({ serviceName: item.catalog.name, vehicleLabel: name, forecast: item.forecast, trigger, unit: usageUnit(vehicle.vehicle_type) });
      const key = dedupeKey(userId, sid, item.forecast.cycleKey, trigger.code);
      const link = `/app/veiculos/${vehicle.id}`;
      const { data: inserted, error } = await admin.from("notifications").insert({
        user_id: userId, org_id: orgId, vehicle_id: vehicle.id, schedule_id: sid, kind: trigger.kind,
        title: msg.title, body: msg.body, link, dedupe_key: key,
        data: { trigger: trigger.code, catalog_code: item.catalog.code, status: item.forecast.status },
      }).select("id").maybeSingle();
      if (error) {
        if (alreadySent(error)) continue; // já notificado neste ciclo/gatilho
        throw error;
      }
      if (!inserted) continue; // o serviço foi registrado enquanto a tarefa rodava
      out.created++;
      await deliver(admin, inserted.id as string, userId, p, msg, link, out);
    }
  }
  return out;
}

interface OpenDeadline {
  id: string; org_id: string; vehicle_id: string; title: string; due_on: string;
  vehicles: { make_name: string; model_name: string; model_year: number | null; archived_at: string | null } | null;
}

/**
 * Avisos de prazos (licenciamento, IPVA, seguro...): 30, 15, 7, 1 e 0 dias antes
 * e a cada 7 dias depois de vencido. Sem duplicar (dedupe_key único no banco).
 */
export async function runDeadlinesJob(admin: SupabaseClient, today: string = todayIso()) {
  const summary = { deadlines: 0, notifications: 0, emails: 0, pushes: 0, skipped: 0, errors: [] as string[] };
  const horizon = new Date(Date.parse(`${today}T00:00:00Z`) + 30 * 86_400_000).toISOString().slice(0, 10);
  const open = await fetchAll<OpenDeadline>((from, to) => admin.from("vehicle_deadlines")
    .select("id, org_id, vehicle_id, title, due_on, vehicles(make_name, model_name, model_year, archived_at)", { count: "exact" })
    .is("completed_at", null).is("canceled_at", null).lte("due_on", horizon).order("due_on").order("id").range(from, to).returns<OpenDeadline[]>());
  const memberCache = new Map<string, string[]>();
  const names = alertNames(admin);
  for (const d of open) {
    if (!d.vehicles || d.vehicles.archived_at) continue;
    summary.deadlines++;
    const { days } = deadlineStatus(d.due_on, today);
    const code = deadlineTrigger(days);
    if (!code) continue;
    try {
      let userIds = memberCache.get(d.org_id);
      if (!userIds) {
        const members = mustData(await admin.from("organization_members").select("user_id").eq("org_id", d.org_id).in("role", ["owner", "admin", "manager", "driver"]), "membros da conta");
        userIds = members.map((m: { user_id: string }) => m.user_id);
        memberCache.set(d.org_id, userIds);
      }
      const msg = deadlineMessage({ title: d.title, vehicleLabel: (await names(d.org_id)).get(d.vehicle_id) ?? vehicleLabel(d.vehicles), dueOn: d.due_on, days });
      const link = `/app/veiculos/${d.vehicle_id}?aba=prazos`;
      for (const userId of userIds) {
        // Antes de gravar o aviso: se a leitura falhar, a próxima execução ainda tenta de novo.
        const p = mustData(await admin.from("notification_preferences").select("*").eq("user_id", userId).maybeSingle<Prefs>(), "preferências de aviso");
        const { data: inserted, error: insErr } = await admin.from("notifications").insert({
          user_id: userId, org_id: d.org_id, vehicle_id: d.vehicle_id, deadline_id: d.id, kind: "document_expiring",
          title: msg.title, body: msg.body, link, dedupe_key: deadlineDedupeKey(userId, d.id, d.due_on, code),
          data: { trigger: code, due_on: d.due_on },
        }).select("id").maybeSingle();
        if (insErr) {
          if (alreadySent(insErr)) continue;
          throw insErr;
        }
        if (!inserted) continue; // o prazo mudou enquanto a tarefa rodava
        summary.notifications++;
        await deliver(admin, inserted.id as string, userId, p ?? undefined, msg, link, summary);
      }
    } catch (e) {
      summary.errors.push(`${d.id}: ${errorText(e)}`);
    }
  }
  return summary;
}

/** Entrega por e-mail e push conforme a preferência do usuário (também usada por workshop-jobs). */
export async function deliver(
  admin: SupabaseClient, notificationId: string, userId: string, p: Prefs | undefined,
  msg: { title: string; body: string }, link: string, out: { emails: number; pushes: number; skipped: number; errors: string[] },
) {
  const record = async (channel: "email" | "push", status: string, error?: string, providerId?: string) => {
    const { error: saveError } = await admin.from("notification_deliveries").upsert({
      notification_id: notificationId, channel, status, attempts: 1, last_error: error ?? null,
      provider_message_id: providerId ?? null, sent_at: status === "sent" ? new Date().toISOString() : null, last_attempt_at: new Date().toISOString(),
    }, { onConflict: "notification_id,channel" });
    if (saveError) out.errors.push(`${notificationId}: resultado do envio não foi gravado`);
  };
  if (p?.email ?? true) {
    const { data: u, error } = await admin.auth.admin.getUserById(userId);
    // O aviso já está no app: a falha do canal fica registrada e a tarefa diária termina com erro.
    if (error) {
      // Sem provedor não houve tentativa: "failed" entraria na fila de reenvio.
      await record("email", integrations.email ? "failed" : "skipped", "Endereço não pôde ser lido");
      out.errors.push(`${notificationId}: endereço de e-mail não pôde ser lido`);
    }
    const email = u?.user?.email;
    if (email) {
      const r = await sendEmail(email, msg.title, msg.body, link, undefined, `aviso-${notificationId}-1`);
      await record("email", r.status, r.error, r.providerId);
      if (r.status === "sent") out.emails++; else out.skipped++;
      if (r.status === "failed") out.errors.push(`${notificationId}: e-mail não enviado`);
    }
  }
  if (p?.push) {
    const { data: subs, error } = await admin.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", userId);
    if (error) out.errors.push(`${notificationId}: aparelhos inscritos não puderam ser lidos`);
    let status: "sent" | "failed" | "skipped" = error ? "failed" : "skipped";
    let lastErr: string | undefined = error ? "Aparelhos inscritos não puderam ser lidos" : undefined;
    for (const s of (subs ?? []) as { id: string; endpoint: string; p256dh: string; auth: string }[]) {
      const r = await sendPush(s, { title: msg.title, body: msg.body, link });
      if (r.gone) await admin.from("push_subscriptions").delete().eq("id", s.id);
      if (r.status === "sent") status = "sent"; else lastErr = r.error;
      if (r.status === "skipped") break;
    }
    await record("push", status, status === "sent" ? undefined : lastErr ?? "Nenhum dispositivo inscrito");
    if (status === "sent") out.pushes++; else out.skipped++;
  }
}
