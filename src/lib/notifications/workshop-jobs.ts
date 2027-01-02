import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mustData } from "@/lib/db-result";
import { fetchAll } from "@/lib/paginate";
import { errorText } from "@/lib/job-runs";
import type { WorkshopStatus } from "@/lib/types";
import { isSuspended } from "@/lib/workshop-status";
import { alreadySent } from "./dedupe";
import { alertNames } from "./alert-names";
import { deliver } from "./dispatch";
import { addDays, diffDays } from "@/lib/maintenance/dates";
import { todayIso, vehicleLabel } from "@/lib/format";
import { chatTime } from "@/lib/chat";
import { warrantyMessage, warrantyTrigger } from "@/lib/workshop-warranty";

interface Summary { checked: number; notifications: number; emails: number; pushes: number; skipped: number; errors: string[] }
const empty = (): Summary => ({ checked: 0, notifications: 0, emails: 0, pushes: 0, skipped: 0, errors: [] });
type V = { make_name: string; model_name: string; model_year: number | null } | null;

async function send(admin: SupabaseClient, out: Summary, userId: string, n: {
  kind: "appointment" | "warranty_expiring"; title: string; body: string; link: string; dedupe: string; orgId?: string | null; vehicleId?: string | null; data?: Record<string, string>;
}) {
  const prefs = mustData(await admin.from("notification_preferences").select("*").eq("user_id", userId).maybeSingle(), "preferências de aviso");
  const { data, error } = await admin.from("notifications").insert({
    user_id: userId, kind: n.kind, title: n.title, body: n.body, link: n.link, dedupe_key: n.dedupe, org_id: n.orgId ?? null, vehicle_id: n.vehicleId ?? null, data: n.data ?? {},
  }).select("id").single();
  if (error) {
    if (alreadySent(error)) return; // já avisado
    throw error;
  }
  out.notifications++;
  await deliver(admin, data.id as string, userId, (prefs as Parameters<typeof deliver>[3] | null) ?? undefined, { title: n.title, body: n.body }, n.link, out);
}

interface Reminder { id: string; org_id: string; vehicle_id: string; workshop_id: string; requested_by: string; booked_by_workshop: boolean; confirmed_start: string; workshops: { name: string; status: WorkshopStatus } | null; vehicles: V }

/** Véspera: lembra quem pediu o horário e manda à oficina a lista do dia seguinte (horário de Brasília). */
export async function runAppointmentRemindersJob(admin: SupabaseClient, today: string = todayIso()): Promise<Summary> {
  const out = empty();
  const day = addDays(today, 1);
  const rows = await fetchAll<Reminder>((from, to) => admin.from("appointments")
    .select("id, org_id, vehicle_id, workshop_id, requested_by, booked_by_workshop, confirmed_start, workshops(name, status), vehicles(make_name, model_name, model_year)", { count: "exact" })
    .eq("status", "confirmed").gte("confirmed_start", `${day}T00:00:00-03:00`).lt("confirmed_start", `${addDays(day, 1)}T00:00:00-03:00`).order("confirmed_start").order("id").range(from, to).returns<Reminder[]>());
  const byShop = new Map<string, typeof rows>();
  const names = alertNames(admin);
  for (const a of rows) {
    out.checked++;
    byShop.set(a.workshop_id, [...(byShop.get(a.workshop_id) ?? []), a]);
    if (a.booked_by_workshop) continue; // cliente sem o app: a oficina vê na lista do dia e liga
    try {
      await send(admin, out, a.requested_by, {
        kind: "appointment", title: `Amanhã às ${chatTime(a.confirmed_start)}: ${a.workshops?.name ?? "oficina"}`,
        body: isSuspended(a.workshops) ? "Esta oficina está suspensa no EasyCARe. O horário não foi cancelado: fale com ela antes de levar o veículo." : `Leve ${a.vehicles ? `o ${(await names(a.org_id)).get(a.vehicle_id) ?? vehicleLabel(a.vehicles)}` : "o veículo"} amanhã às ${chatTime(a.confirmed_start)}. Se não puder ir, cancele no app para liberar o horário.`,
        // O horário entra na chave: remarcar gera um lembrete novo.
        link: "/app/agendamentos", dedupe: `appt-reminder:${a.requested_by}:${a.id}:${a.confirmed_start}`, orgId: a.org_id, vehicleId: a.vehicle_id,
      });
    } catch (e) { out.errors.push(`${a.id}: ${errorText(e)}`); }
  }
  for (const [ws, list] of byShop) {
    try {
      const staff = mustData(await admin.from("workshop_employees").select("user_id").eq("workshop_id", ws).eq("is_active", true), "equipe da oficina");
      const body = list.slice(0, 5).map((a) => `${chatTime(a.confirmed_start)} ${a.vehicles ? vehicleLabel(a.vehicles) : "veículo"}`).join(", ") + (list.length > 5 ? ` e mais ${list.length - 5}` : "");
      for (const { user_id } of staff as { user_id: string }[]) {
        await send(admin, out, user_id, { kind: "appointment", title: list.length === 1 ? "1 veículo agendado para amanhã" : `${list.length} veículos agendados para amanhã`, body: `${body}.`, link: "/app/oficina/agenda", dedupe: `appt-digest:${user_id}:${ws}:${day}` });
      }
    } catch (e) { out.errors.push(`${ws}: ${errorText(e)}`); }
  }
  return out;
}

/** Garantias a 30, 7 e 0 dias do fim: avisa titular, administradores e gestores da conta. */
export async function runWarrantiesJob(admin: SupabaseClient, today: string = todayIso()): Promise<Summary> {
  const out = empty();
  const members = new Map<string, string[]>();
  const names = alertNames(admin);
  for (let from = 0; ; from += 500) {
    const { data, error } = await admin.from("warranties")
      .select("id, part_name, warranty_until, service_order_id, vehicle_id, workshops(name), vehicles(org_id, make_name, model_name, model_year, archived_at)")
      .gte("warranty_until", today).lte("warranty_until", addDays(today, 30)).order("id").range(from, from + 499);
    if (error) throw error;
    const rows = (data ?? []) as unknown as { id: string; part_name: string; warranty_until: string; service_order_id: string | null; vehicle_id: string; workshops: { name: string } | null; vehicles: (NonNullable<V> & { org_id: string; archived_at: string | null }) | null }[];
    for (const w of rows) {
      if (!w.vehicles || w.vehicles.archived_at) continue;
      out.checked++;
      const days = diffDays(today, w.warranty_until);
      const code = warrantyTrigger(days);
      if (!code) continue;
      try {
        const org = w.vehicles.org_id;
        if (!members.has(org)) {
          const m = mustData(await admin.from("organization_members").select("user_id").eq("org_id", org).in("role", ["owner", "admin", "manager"]), "gestores da conta");
          members.set(org, (m as { user_id: string }[]).map((x) => x.user_id));
        }
        const msg = warrantyMessage({ part: w.part_name, vehicle: (await names(org)).get(w.vehicle_id) ?? vehicleLabel(w.vehicles), until: w.warranty_until, days, workshop: w.workshops?.name ?? null });
        for (const userId of members.get(org) ?? []) {
          await send(admin, out, userId, {
            kind: "warranty_expiring", ...msg, link: w.service_order_id ? `/app/agendamentos/os/${w.service_order_id}` : "/app/agendamentos#garantias",
            dedupe: `warranty:${userId}:${w.id}:${code}`, orgId: org, vehicleId: w.vehicle_id, data: { trigger: code, warranty_until: w.warranty_until },
          });
        }
      } catch (e) { out.errors.push(`${w.id}: ${errorText(e)}`); }
    }
    if (rows.length < 500) break;
  }
  return out;
}
