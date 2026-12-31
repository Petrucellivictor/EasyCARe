import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { MaintenanceStatus } from "@/lib/maintenance/engine";
import { mustData } from "@/lib/db-result";
import { computeHealthIndex, STATUS_SEVERITY, worstStatus } from "@/lib/maintenance/engine";
import type { Vehicle } from "@/lib/types";
import { BUCKET } from "@/lib/vehicles";

export interface ScheduleSummary {
  catalog_id: string;
  status: MaintenanceStatus;
  is_enabled: boolean;
  estimated_due_date: string | null;
  remaining_km: number | null;
  remaining_days: number | null;
  due_by: "km" | "time" | null;
  due_km: number | null;
  maintenance_catalog: { name: string; code: string; system: string };
}

export interface VehicleWithStatus extends Vehicle {
  schedules: ScheduleSummary[];
  worst: MaintenanceStatus;
  health: number | null;
  next: ScheduleSummary | null;
  photoUrl: string | null;
}

const ACTIONABLE: MaintenanceStatus[] = ["ok", "scheduled", "soon", "urgent", "overdue"];

export function nextDue(schedules: ScheduleSummary[]): ScheduleSummary | null {
  return schedules
    .filter((s) => s.is_enabled && ACTIONABLE.includes(s.status) && s.estimated_due_date)
    .sort((a, b) => STATUS_SEVERITY[b.status] - STATUS_SEVERITY[a.status] || (a.estimated_due_date ?? "").localeCompare(b.estimated_due_date ?? ""))[0] ?? null;
}

/** Endereço estável das fotos que a pessoa pode ver. Mesma ideia de workshopFileLinks: a assinatura daqui só confere o acesso. */
export async function fileLinks(supabase: SupabaseClient, paths: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(paths.filter(Boolean))];
  if (!unique.length) return new Map();
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(unique, 60);
  // Foto é complemento: sem o Storage, a manutenção continua aparecendo.
  if (error) console.error("[storage] endereços das fotos", error.name);
  const out = new Map<string, string>();
  for (const d of data ?? []) if (d.path && d.signedUrl) out.set(d.path, `/api/arquivos?path=${encodeURIComponent(d.path)}`);
  return out;
}

export async function listVehiclesWithStatus(supabase: SupabaseClient, orgId: string, opts: { archived?: boolean } = {}): Promise<VehicleWithStatus[]> {
  let q = supabase
    .from("vehicles")
    .select("*, schedules:maintenance_schedules(catalog_id, status, is_enabled, estimated_due_date, remaining_km, remaining_days, due_by, due_km, maintenance_catalog(name, code, system))")
    .eq("org_id", orgId)
    .order("created_at", { ascending: true });
  q = opts.archived ? q.not("archived_at", "is", null) : q.is("archived_at", null);
  const rows = mustData(await q, "veículos da conta") as unknown as (Vehicle & { schedules: ScheduleSummary[] })[];
  const urls = await fileLinks(supabase, rows.map((r) => r.photo_path ?? ""));
  return rows.map((v) => {
    const enabled = v.schedules.filter((s) => s.is_enabled);
    return {
      ...v,
      worst: worstStatus(enabled.map((s) => s.status)),
      health: computeHealthIndex(enabled.map((s) => s.status)).score,
      next: nextDue(enabled),
      photoUrl: v.photo_path ? urls.get(v.photo_path) ?? null : null,
    };
  });
}
