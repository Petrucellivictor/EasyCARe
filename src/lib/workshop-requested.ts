import type { ServiceOrderItem } from "@/lib/types";

/** O que o cliente pediu no agendamento e o que a entrega da OS vai marcar no plano (regras puras, testadas). */
export interface Requested { catalog_ids: string[]; service_ids: string[] }
export interface RequestedService { id: string; name: string; catalog_id: string | null }
export interface CatalogName { id: string; name: string }
/** `serviceId` nulo: item do plano pedido direto. `catalogId` nulo: a oficina não ligou este serviço a um item do plano. */
export interface RequestedOption { key: string; label: string; serviceId: string | null; catalogId: string | null }

/** Serviços pedidos e, em seguida, os itens do plano que nenhum desses serviços já representa. */
export function requestedOptions(asked: Requested, services: RequestedService[], catalog: CatalogName[]): RequestedOption[] {
  const known = new Map(services.map((x) => [x.id, x]));
  const picked = [...new Set(asked.service_ids)].map((id) => ({ key: `s:${id}`, label: known.get(id)?.name ?? "Serviço removido do cadastro", serviceId: id, catalogId: known.get(id)?.catalog_id ?? null }));
  const covered = new Set(picked.map((o) => o.catalogId));
  return [
    ...picked,
    ...[...new Set(asked.catalog_ids)].filter((id) => !covered.has(id))
      .map((id) => ({ key: `c:${id}`, label: catalog.find((c) => c.id === id)?.name ?? "Item do plano", serviceId: null, catalogId: id })),
  ];
}

export type LinkItem = Pick<ServiceOrderItem, "catalog_id" | "approval_status" | "requested_service_id">;

/**
 * `approved` entra sozinho no histórico. `blocked` foi recusado (ou espera resposta) e não pode ser marcado: vale o item
 * do plano escolhido na linha e o do serviço pedido que ela atende, salvo outra linha aprovada que o cubra. O banco confere de novo.
 */
export function planLinks(items: LinkItem[], requested: RequestedOption[]): { approved: string[]; blocked: string[] } {
  const viaService = new Map(requested.map((o) => [o.serviceId, o.catalogId]));
  const approved = new Set<string>(), covered = new Set<string>(), refused = new Set<string>();
  for (const i of items) {
    const ok = i.approval_status === "approved";
    if (ok && i.catalog_id) approved.add(i.catalog_id);
    for (const id of [i.catalog_id, i.requested_service_id ? viaService.get(i.requested_service_id) : null]) if (id) (ok ? covered : refused).add(id);
  }
  return { approved: [...approved], blocked: [...refused].filter((id) => !covered.has(id)) };
}

/**
 * Situação de cada pedido na entrega: `linked` reinicia o plano, `refused` o cliente não aprovou,
 * `missing` ficou sem vínculo. Vale o que o mecânico escolheu no item, nunca a semelhança de nome.
 * Mesma regra de `so_unlinked_requests`, no banco.
 */
export function requestStatus(o: RequestedOption, items: LinkItem[], marked: string[], requested: RequestedOption[]): "linked" | "refused" | "missing" {
  const { approved, blocked } = planLinks(items, requested);
  const own = o.serviceId ? items.filter((i) => i.requested_service_id === o.serviceId) : [];
  if (own.some((i) => i.approval_status === "approved" && i.catalog_id)) return "linked";
  if (o.catalogId && (approved.includes(o.catalogId) || marked.includes(o.catalogId))) return "linked";
  if (own.some((i) => i.approval_status === "approved")) return "missing";
  if (own.length > 0 || (o.catalogId && blocked.includes(o.catalogId))) return "refused";
  return "missing";
}

/** Identifica exatamente o que foi avisado: a confirmação só vale para esta lista. */
export const confirmationKey = (missing: RequestedOption[]) => missing.map((o) => o.key).sort().join(",");

/** De uma lista da mais nova para a mais antiga, a primeira decisão de cada OS. */
export function latestByOrder<T extends { service_orders: { id: string } }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((r) => !seen.has(r.service_orders.id) && seen.add(r.service_orders.id));
}
