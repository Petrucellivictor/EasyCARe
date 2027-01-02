import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/paginate";
import { alertVehicleNames, type NamedVehicle } from "@/lib/vehicle-name";

export type AlertNames = (orgId: string) => Promise<Map<string, string>>;

/** Nomes dos veículos ativos por conta, lidos uma vez por execução. */
export function alertNames(admin: SupabaseClient): AlertNames {
  const cache = new Map<string, Promise<Map<string, string>>>();
  return (orgId) => {
    let names = cache.get(orgId);
    if (!names) {
      names = fetchAll<NamedVehicle & { id: string }>((from, to) => admin.from("vehicles")
        .select("id, make_name, model_name, model_year, plate, hull_registration, vehicle_type", { count: "exact" }).eq("org_id", orgId).is("archived_at", null).order("id").range(from, to)).then(alertVehicleNames);
      cache.set(orgId, names);
      // Uma falha passageira não pode valer para os outros veículos da conta.
      names.catch(() => cache.delete(orgId));
    }
    return names;
  };
}
