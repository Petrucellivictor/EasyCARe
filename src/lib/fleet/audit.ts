/** Transforma o registro de auditoria em frases. Só campos conhecidos aparecem; o resto vira "outros dados". */
import { FUEL_LABEL, ROLE_LABEL } from "@/lib/labels";
import { formatDate } from "@/lib/format";
import type { FuelType, OrgRole } from "@/lib/types";

export interface AuditRow {
  id: number; created_at: string; actor_id: string | null; actor_name: string | null; action: string; entity_type: string; entity_id: string | null;
  subject: string | null; vehicle_label: string | null; metadata: Record<string, unknown>;
}

export const AUDIT_ENTITIES: Record<string, string> = {
  vehicles: "Veículos", maintenance_records: "Manutenções", fuel_logs: "Abastecimentos", vehicle_deadlines: "Prazos", vehicle_checklists: "Checklists",
  vehicle_drivers: "Motoristas", driver_licenses: "CNH", organization_members: "Pessoas da conta", vehicle_share_links: "Links de histórico",
  telemetry_sources: "Quilometragem automática", org_api_keys: "Chaves da API", org_fleet_settings: "Regras da frota", subscriptions: "Assinatura", payments: "Pagamentos", service_orders: "Ordens de serviço",
};
export const isAuditEntity = (v: unknown): v is string => typeof v === "string" && Object.hasOwn(AUDIT_ENTITIES, v);

const FIELD: Record<string, string> = {
  plate: "placa", hull_registration: "inscrição", make_name: "marca", model_name: "modelo", version_name: "versão", color: "cor", fuel: "combustível", current_km: "uso",
  weekly_km_avg: "média semanal", notes: "observações", photo_path: "foto", category: "categoria", engine: "motor", model_year: "ano/modelo", manufacture_year: "ano de fabricação",
  usage_type: "tipo de uso", severe_usage: "uso severo", severe_conditions: "condições de uso", transmission: "câmbio", due_on: "vencimento", title: "título",
  role: "papel", ends_on: "data de término", status: "situação", plan_id: "plano", document_id: "documento", current_period_end: "fim do período",
};
const HIDDEN = new Set(["id", "org_id", "vehicle_id", "user_id", "created_at", "created_by", "updated_by", "ended_by", "current_km_updated_at", "completed_by", "make_id", "model_id", "version_id"]);

function changed(m: Record<string, unknown>): Record<string, unknown> {
  const c = m.changed;
  return typeof c === "object" && c !== null && !Array.isArray(c) ? (c as Record<string, unknown>) : {};
}
const isRole = (v: unknown): v is OrgRole => typeof v === "string" && Object.hasOwn(ROLE_LABEL, v);
const isFuel = (v: unknown): v is FuelType => typeof v === "string" && Object.hasOwn(FUEL_LABEL, v);

export function auditChanges(m: Record<string, unknown>): string[] {
  const out: string[] = [];
  let other = 0;
  for (const [k, v] of Object.entries(changed(m))) {
    if (HIDDEN.has(k)) continue;
    const label = FIELD[k];
    if (!label) { other++; continue; }
    if (v == null || v === "") out.push(`${label} removida ou vazia`);
    else if (k === "current_km" && typeof v === "number") out.push(`${label}: ${v.toLocaleString("pt-BR")}`);
    else if (k === "role" && isRole(v)) out.push(`${label}: ${ROLE_LABEL[v]}`);
    else if (k === "fuel" && isFuel(v)) out.push(`${label}: ${FUEL_LABEL[v]}`);
    else if ((k === "due_on" || k === "ends_on" || k === "current_period_end") && typeof v === "string") out.push(`${label}: ${formatDate(v)}`);
    else if (["plate", "hull_registration", "make_name", "model_name", "version_name", "color", "title", "category", "engine"].includes(k) && typeof v === "string") out.push(`${label}: ${v.slice(0, 80)}`);
    else if (typeof v === "number") out.push(`${label}: ${v}`);
    else if (typeof v === "boolean") out.push(`${label}: ${v ? "sim" : "não"}`);
    else out.push(`${label} alterada`);
  }
  if (other > 0 && out.length === 0) out.push("outros dados internos");
  return out;
}

/** Frase curta, sem o nome de quem fez (a tela mostra ao lado). */
export function describeAudit(r: AuditRow): string {
  const c = changed(r.metadata);
  const v = r.vehicle_label;
  const on = v ? ` do ${v}` : "";
  const subject = r.subject ? `“${r.subject}”` : "";
  const ins = r.action === "insert";
  switch (r.entity_type) {
    case "vehicles": {
      const name = v ?? "um veículo";
      if (ins) return `Cadastrou ${name}`;
      if (r.action === "delete") return "Excluiu um veículo";
      if ("archived_at" in c) return c.archived_at ? `Arquivou ${name}` : `Reativou ${name}`;
      const keys = Object.keys(c).filter((k) => !HIDDEN.has(k));
      if (keys.length === 1 && keys[0] === "current_km") return `Atualizou a quilometragem do ${name}`;
      return `Editou ${name}`;
    }
    case "maintenance_records": return ins ? `Registrou a manutenção ${subject}${on}`.trim() : "voided_at" in c ? `Anulou a manutenção ${subject}${on}` : `Alterou a manutenção ${subject}${on}`;
    case "fuel_logs": return ins ? `Lançou um abastecimento${on}` : `Anulou um abastecimento${on}`;
    case "vehicle_deadlines": return ins ? `Criou o prazo ${subject}${on}` : "completed_at" in c ? `Concluiu o prazo ${subject}${on}` : "canceled_at" in c ? `Cancelou o prazo ${subject}${on}` : `Editou o prazo ${subject}${on}`;
    case "vehicle_checklists": return `Fez o checklist pré-viagem${on}`;
    case "vehicle_drivers": return ins ? `Colocou ${r.subject ?? "uma pessoa"} como motorista${on}` : `Encerrou o período de ${r.subject ?? "uma pessoa"} como motorista${on}`;
    case "driver_licenses": return `Atualizou a CNH de ${r.subject ?? "uma pessoa"}`;
    case "organization_members": return ins ? "Entrou uma nova pessoa na conta" : r.action === "delete" ? "Removeu uma pessoa da conta" : "Mudou o papel de uma pessoa";
    case "vehicle_share_links": return ins ? `Criou um link de histórico${on}` : "revoked_at" in c ? "Revogou um link de histórico" : "Atualizou um link de histórico";
    case "telemetry_sources": {
      const name = r.subject ? `“${r.subject}”` : "uma fonte automática";
      return ins ? `Cadastrou o aparelho ${name}${on}` : r.action === "disable" ? `Desligou ${name}${on}` : `Ligou ${name}${on}`;
    }
    case "org_api_keys": return r.action === "revoke" ? `Revogou a chave da API ${subject}` : `Criou a chave da API ${subject}`;
    case "org_fleet_settings": return r.metadata.drivers_only_assigned === true ? "Limitou os registros dos motoristas aos veículos que estão com eles" : "Liberou os motoristas para registrar em todos os veículos";
    case "subscriptions": return ins ? "Iniciou a assinatura" : "plan_id" in c ? "Mudou o plano da conta" : "Atualizou a assinatura";
    case "service_orders": return `A oficina entregou a OS ${typeof r.metadata.number === "number" ? `#${r.metadata.number} ` : ""}e confirmou que parte do pedido não atualiza o plano`;
    case "payments": return ins ? "Gerou uma cobrança" : "Atualizou uma cobrança";
    default: return ins ? "Criou um registro" : r.action === "delete" ? "Removeu um registro" : "Atualizou um registro";
  }
}
