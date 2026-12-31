import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mustData } from "@/lib/db-result";
import { requestedOptions, type CatalogName, type Requested, type RequestedOption, type RequestedService } from "@/lib/workshop-requested";

/** Serviços e itens do plano pedidos no agendamento. Sem agendamento, lista vazia. Lança se a consulta falhar. */
export async function loadRequested(supabase: SupabaseClient, workshopId: string, appointmentId: string | null): Promise<RequestedOption[]> {
  if (!appointmentId) return [];
  const asked = mustData(await supabase.from("appointments").select("catalog_ids, service_ids")
    .eq("id", appointmentId).eq("workshop_id", workshopId).maybeSingle(), "pedido do cliente") as Requested | null;
  if (!asked) return [];
  const [services, catalog] = await Promise.all([
    asked.service_ids.length ? supabase.from("workshop_services").select("id, name, catalog_id").eq("workshop_id", workshopId).in("id", asked.service_ids) : { data: [], error: null },
    asked.catalog_ids.length ? supabase.from("maintenance_catalog").select("id, name").in("id", asked.catalog_ids) : { data: [], error: null },
  ]);
  return requestedOptions(asked, mustData(services, "serviços pedidos") as RequestedService[], mustData(catalog, "itens do plano pedidos") as CatalogName[]);
}
