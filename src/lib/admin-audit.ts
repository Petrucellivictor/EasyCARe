/** Nomes da auditoria da plataforma para a equipe ler. O nome da tabela continua nos detalhes técnicos. */
import { AUDIT_ENTITIES } from "@/lib/fleet/audit";

export const ADMIN_AUDIT_ENTITIES: Record<string, string> = {
  ...AUDIT_ENTITIES,
  subscriptions: "Assinaturas", profiles: "Usuários", "auth.users": "Acesso de usuários", subscription_plans: "Planos e preços", workshops: "Oficinas",
  reviews: "Avaliações de oficinas", quote_approvals: "Decisões de orçamento", organization_invitations: "Convites de conta",
  vehicle_listings: "Anúncios", listing_verifications: "Análise de anúncios", listing_reports: "Denúncias de anúncios",
  data_subject_requests: "Solicitações LGPD", maintenance_catalog: "Catálogo de manutenção", maintenance_intervals: "Intervalos técnicos",
  platform_announcements: "Comunicados", payment_refunds: "Devoluções", service_order_links: "Links de ordem de serviço", workshop_customers: "Clientes da oficina", service_order_payments: "Recebimento da oficina", workshop_parts: "Estoque de peças", walk_in_claims: "Pedidos para assumir veículo",
};

export const ADMIN_AUDIT_ACTIONS: Record<string, string> = {
  insert: "Cadastro", update: "Alteração", delete: "Exclusão", revoke: "Revogação", enable: "Ativação", disable: "Desativação",
  "user.access_blocked": "Bloqueio de acesso", "user.access_restored": "Liberação de acesso", "announcement.sent": "Envio de comunicado",
  "service_order.unlinked_confirmed": "Entrega de OS com pedido do cliente sem vínculo com o plano",
  "customer.erased": "Remoção dos dados de um cliente da oficina",
  "customer.claimed": "Veículos de balcão passados para a conta do cliente",
  "workshop.suspended": "Suspensão de oficina", "workshop.unsuspended": "Fim da suspensão de oficina",
  "billing.alert_resolved": "Pagamento sem conta marcado como conferido",
  "billing.refund_requested": "Pedido de devolução de pagamento", "billing.refund_processing": "Devolução aceita pelo Asaas", "billing.refund_awaiting_payer": "Devolução de boleto à espera de quem pagou",
  "billing.refund_done": "Devolução confirmada pelo Asaas", "billing.refund_failed": "Devolução não realizada",
};

/** "Alteração em Assinaturas". Ação ou assunto sem tradução aparece como registro genérico; o código fica nos detalhes. */
export function describeAdminAudit(r: { action: string; entity_type: string }): string {
  const action = ADMIN_AUDIT_ACTIONS[r.action] ?? "Outra ação";
  if (r.action.includes(".") && ADMIN_AUDIT_ACTIONS[r.action]) return action; // já diz o assunto
  return `${action} em ${ADMIN_AUDIT_ENTITIES[r.entity_type] ?? "outros registros"}`;
}
