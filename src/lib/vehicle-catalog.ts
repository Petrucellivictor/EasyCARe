import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { VehicleType } from "@/lib/types";
import type { CatalogModel } from "@/lib/vehicle-suggestions";

/** Base de veículos da equipe, para as sugestões do cadastro. Falha aqui não impede cadastrar: fica a lista fixa. */
export async function loadCatalogModels(supabase: SupabaseClient): Promise<CatalogModel[]> {
  const { data, error } = await supabase.from("vehicle_makes").select("name, vehicle_types, vehicle_models(name, vehicle_type, is_active)").limit(500);
  if (error) { console.error("[easycare] sugestões de veículos", error.message); return []; }
  return ((data ?? []) as { name: string; vehicle_types: VehicleType[]; vehicle_models: { name: string; vehicle_type: VehicleType; is_active: boolean }[] }[])
    .flatMap((m) => [{ make: m.name, model: null, types: m.vehicle_types }, ...m.vehicle_models.filter((x) => x.is_active).map((x) => ({ make: m.name, model: x.name, types: [x.vehicle_type] }))]);
}
