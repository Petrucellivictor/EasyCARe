import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { todayIso } from "@/lib/format";
import { diffDays } from "@/lib/maintenance/dates";
import { licenseDedupeKey, licenseMessage, licenseTrigger } from "@/lib/fleet/license";
import { mustData } from "@/lib/db-result";
import { errorText } from "@/lib/job-runs";
import { alreadySent } from "./dedupe";
import { deliver } from "./dispatch";

interface LicenseRow { org_id: string; user_id: string; expires_on: string; profiles: { full_name: string | null } | null }

/**
 * Job diário: avisa a pessoa e os gestores 30 e 7 dias antes, e no dia, do
 * vencimento da CNH. Só contas com o recurso "drivers"; sem duplicar (dedupe_key).
 */
export async function runDriverLicensesJob(admin: SupabaseClient, today: string = todayIso()) {
  const summary = { licenses: 0, notifications: 0, emails: 0, pushes: 0, skipped: 0, errors: [] as string[] };
  const horizon = new Date(Date.parse(`${today}T00:00:00Z`) + 30 * 86_400_000).toISOString().slice(0, 10);
  const orgs = new Map<string, { enabled: boolean; managers: string[] }>();
  const PAGE = 500;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin.from("driver_licenses").select("org_id, user_id, expires_on, profiles!driver_licenses_user_id_fkey(full_name)")
      .lte("expires_on", horizon).order("org_id").order("user_id").range(from, from + PAGE - 1);
    if (error) throw error;
    const rows = (data ?? []) as unknown as LicenseRow[];
    for (const l of rows) {
      try {
        let org = orgs.get(l.org_id);
        if (!org) {
          const [{ data: enabled, error: featureError }, members] = await Promise.all([
            admin.rpc("org_has_feature", { p_org: l.org_id, p_key: "drivers" }),
            admin.from("organization_members").select("user_id").eq("org_id", l.org_id).in("role", ["owner", "admin", "manager"]),
          ]);
          if (featureError) throw featureError;
          org = { enabled: enabled === true, managers: (mustData(members, "gestores da conta") as { user_id: string }[]).map((m) => m.user_id) };
          orgs.set(l.org_id, org);
        }
        if (!org.enabled) continue;
        summary.licenses++;
        const days = diffDays(today, l.expires_on);
        const code = licenseTrigger(days);
        if (!code) continue;
        for (const userId of new Set([l.user_id, ...org.managers])) {
          const own = userId === l.user_id;
          const msg = licenseMessage({ driverName: l.profiles?.full_name ?? "um motorista", own, expiresOn: l.expires_on, days });
          const link = own ? "/app/frota" : "/app/frota/motoristas";
          const prefs = mustData(await admin.from("notification_preferences").select("*").eq("user_id", userId).maybeSingle(), "preferências de aviso");
          const { data: inserted, error: insErr } = await admin.from("notifications").insert({
            user_id: userId, org_id: l.org_id, kind: "document_expiring", title: msg.title, body: msg.body, link,
            dedupe_key: licenseDedupeKey(userId, l.org_id, l.user_id, l.expires_on, code), data: { trigger: code, due_on: l.expires_on, driver_id: l.user_id },
          }).select("id").maybeSingle();
          if (insErr) {
            if (alreadySent(insErr)) continue;
            throw insErr;
          }
          if (!inserted) continue; // a CNH mudou enquanto a tarefa rodava
          summary.notifications++;
          await deliver(admin, inserted.id as string, userId, prefs ?? undefined, msg, link, summary);
        }
      } catch (e) {
        summary.errors.push(`${l.org_id}: ${errorText(e)}`);
      }
    }
    if (rows.length < PAGE) break;
  }
  return summary;
}
