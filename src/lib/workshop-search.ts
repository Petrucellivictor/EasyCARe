import type { SupabaseClient } from "@supabase/supabase-js";
import type { OpeningHours, VehicleType } from "@/lib/types";
import { VEHICLE_TYPES } from "@/lib/validation";
import { workshopFileLinks } from "@/lib/workshop-files";

export interface WorkshopFilters { q: string; cidade: string; uf: string; tipo: VehicleType | ""; nota: "" | "3" | "4" | "4.5"; abertas: boolean }
export interface WorkshopResult {
  id: string; name: string; city: string | null; state: string | null; district: string | null; description: string | null; specialties: string[]; vehicle_types: VehicleType[];
  opening_hours: OpeningHours; is_demo: boolean; avg_rating: number | null; review_count: number; photo_path: string | null; has_location: boolean; distance_km: number | null; photoUrl?: string | null;
}

export function readFilters(sp: Record<string, string | undefined>): WorkshopFilters {
  const text = (v?: string) => (v ?? "").trim().slice(0, 80);
  return {
    q: text(sp.q), cidade: text(sp.cidade), uf: /^[a-z]{2}$/i.test(sp.uf ?? "") ? (sp.uf as string).toUpperCase() : "",
    tipo: (VEHICLE_TYPES as readonly string[]).includes(sp.tipo ?? "") ? (sp.tipo as VehicleType) : "",
    nota: sp.nota === "3" || sp.nota === "4" || sp.nota === "4.5" ? sp.nota : "", abertas: sp.abertas === "1",
  };
}

/** A posição vai no corpo da chamada, serve só para esta consulta e não é gravada. */
export async function searchWorkshops(supabase: SupabaseClient, f: WorkshopFilters, near?: { lat: number; lng: number }): Promise<WorkshopResult[]> {
  const { data, error } = await supabase.rpc("search_workshops", {
    p_uf: f.uf || null, p_city: f.cidade || null, p_type: f.tipo || null, p_q: f.q || null, p_min_rating: f.nota ? Number(f.nota) : null, p_open_now: f.abertas,
    p_lat: near?.lat ?? null, p_lng: near?.lng ?? null,
  });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as WorkshopResult[];
  const urls = await workshopFileLinks(supabase, rows.map((r) => r.photo_path));
  return rows.map((r) => ({ ...r, photoUrl: r.photo_path ? urls.get(r.photo_path) ?? null : null }));
}
