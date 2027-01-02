import type { MaintenanceStatus, RecommendationSource, ConfidenceLevel } from "@/lib/maintenance/engine";
import type { DocumentType, FuelType, OrgRole, PerformerType, TransmissionType, UsageType, VehicleSystem, VehicleType } from "@/lib/types";
import type { AppointmentStatus, ChecklistKind, GrantScope, QuoteDecision, ServiceOrderStatus, WorkshopRole, WorkshopStatus, ItemApprovalStatus, PlatformRole } from "@/lib/types";

export const VEHICLE_TYPE_LABEL: Record<VehicleType, string> = {
  car: "Carro", motorcycle: "Moto", pickup: "Picape", van: "Van / utilitário", truck: "Caminhão", bus: "Ônibus", jetski: "Jet ski", boat: "Lancha", other: "Outro",
};
export const FUEL_LABEL: Record<FuelType, string> = {
  gasoline: "Gasolina", ethanol: "Etanol", flex: "Flex", diesel: "Diesel", cng: "GNV", electric: "Elétrico", hybrid: "Híbrido", other: "Outro",
};
export const TRANSMISSION_LABEL: Record<TransmissionType, string> = {
  manual: "Manual", automatic: "Automático", automated: "Automatizado", cvt: "CVT", dct: "Dupla embreagem", other: "Outro",
};
export const USAGE_LABEL: Record<UsageType, string> = { urban: "Urbano", highway: "Rodoviário", mixed: "Misto" };
export const SYSTEM_LABEL: Record<VehicleSystem, string> = {
  engine: "Motor", transmission: "Transmissão", brakes: "Freios", cooling: "Arrefecimento",
  suspension_steering: "Suspensão e direção", electrical: "Elétrica", tires: "Pneus",
  high_voltage: "Bateria e recarga", hull: "Casco", propulsion: "Hélice ou turbina", other: "Outros",
};
export const PERFORMER_LABEL: Record<PerformerType, string> = {
  self: "Por conta própria", workshop: "Oficina", third_party: "Outro profissional",
};
export const ROLE_LABEL: Record<OrgRole, string> = {
  owner: "Titular", admin: "Administrador", manager: "Gestor", driver: "Motorista", viewer: "Leitura",
};
export const DOC_TYPE_LABEL: Record<DocumentType, string> = {
  photo: "Foto", invoice: "Nota fiscal", receipt: "Recibo", service_order: "Ordem de serviço",
  technical_report: "Laudo técnico", warranty: "Garantia", registration: "Documento do veículo", insurance: "Seguro", other: "Outro",
};
export const SOURCE_LABEL: Record<RecommendationSource, string> = {
  manufacturer_manual: "Manual do fabricante",
  technical_bulletin: "Boletim técnico oficial",
  trusted_technical: "Fonte técnica confiável",
  complementary: "Recomendação complementar",
  user_defined: "Informado por você",
};
export const CONFIDENCE_LABEL: Record<ConfidenceLevel, string> = { high: "Alta", medium: "Média", low: "Baixa" };

export const SEVERE_CONDITIONS = [
  "Trajetos curtos frequentes (menos de 10 km)",
  "Trânsito intenso / anda e para",
  "Estradas de terra ou poeira",
  "Reboque ou carga pesada frequente",
  "Uso como táxi, aplicativo ou entregas",
  "Longos períodos em marcha lenta",
  "Regiões litorâneas ou de clima extremo",
] as const;

export interface StatusStyle { label: string; short: string; dot: string; badge: string; ring: string; text: string }
export const STATUS_STYLE: Record<MaintenanceStatus, StatusStyle> = {
  ok:             { label: "Em dia",        short: "Em dia",     dot: "bg-status-ok",        badge: "bg-status-ok/12 text-status-ok-ink ring-status-ok/30",               ring: "ring-status-ok",        text: "text-status-ok-ink" },
  scheduled:      { label: "Programada",    short: "Programada", dot: "bg-status-scheduled", badge: "bg-status-scheduled/12 text-status-scheduled-ink ring-status-scheduled/30", ring: "ring-status-scheduled", text: "text-status-scheduled-ink" },
  soon:           { label: "Próxima",       short: "Próxima",    dot: "bg-status-soon",      badge: "bg-status-soon/15 text-status-soon-ink ring-status-soon/40",          ring: "ring-status-soon",      text: "text-status-soon-ink" },
  urgent:         { label: "Urgente",       short: "Urgente",    dot: "bg-status-urgent",    badge: "bg-status-urgent/12 text-status-urgent-ink ring-status-urgent/30",    ring: "ring-status-urgent",    text: "text-status-urgent-ink" },
  overdue:        { label: "Vencida",       short: "Vencida",    dot: "bg-status-overdue",   badge: "bg-status-overdue/12 text-status-overdue-ink ring-status-overdue/30", ring: "ring-status-overdue",   text: "text-status-overdue-ink" },
  not_configured: { label: "Não configurada", short: "Sem dados", dot: "bg-slate-300",       badge: "bg-slate-100 text-slate-600 ring-slate-200",                          ring: "ring-slate-300",        text: "text-slate-600" },
  needs_baseline: { label: "Informe a última realização", short: "Sem histórico", dot: "bg-slate-400", badge: "bg-slate-100 text-slate-700 ring-slate-300",          ring: "ring-slate-400",        text: "text-slate-700" },
};

// ---------- Etapa 3 ----------

export const WORKSHOP_STATUS_LABEL: Record<WorkshopStatus, string> = { pending: "Em análise", approved: "Aprovada", suspended: "Suspensa" };
export const WORKSHOP_ROLE_LABEL: Record<WorkshopRole, string> = { owner: "Responsável", manager: "Gerente", mechanic: "Mecânico", attendant: "Atendente" };
export const APPOINTMENT_STATUS_LABEL: Record<AppointmentStatus, string> = {
  requested: "Aguardando oficina", confirmed: "Confirmado", reschedule_proposed: "Novo horário proposto",
  declined: "Recusado", canceled: "Cancelado", completed: "Veículo recebido", no_show: "Não compareceu",
};
export const SO_STATUS_LABEL: Record<ServiceOrderStatus, string> = {
  scheduled: "Agendada", awaiting_dropoff: "Aguardando entrega do veículo", received: "Veículo recebido", diagnosing: "Em diagnóstico",
  awaiting_approval: "Aguardando aprovação", awaiting_parts: "Aguardando peças", in_service: "Em execução", testing: "Em teste",
  completed: "Serviço concluído", ready_for_pickup: "Pronto para retirada", delivered: "Entregue", canceled: "Cancelada",
};
/** Próximos status que a oficina pode escolher manualmente (entrega é feita pelo formulário próprio). */
export const SO_NEXT: Record<ServiceOrderStatus, ServiceOrderStatus[]> = {
  scheduled: ["awaiting_dropoff", "received", "canceled"],
  awaiting_dropoff: ["received", "canceled"],
  received: ["diagnosing", "awaiting_approval", "canceled"],
  diagnosing: ["awaiting_approval", "canceled"],
  awaiting_approval: ["awaiting_parts", "in_service", "canceled"],
  awaiting_parts: ["in_service", "awaiting_approval", "canceled"],
  in_service: ["testing", "completed", "awaiting_approval", "awaiting_parts", "canceled"],
  testing: ["in_service", "completed", "canceled"],
  completed: ["ready_for_pickup", "canceled"],
  ready_for_pickup: ["canceled"],
  delivered: [],
  canceled: [],
};
export const APPROVAL_LABEL: Record<ItemApprovalStatus, string> = { pending: "Aguardando aprovação", approved: "Aprovado", rejected: "Não aprovado" };
export const QUOTE_DECISION_LABEL: Record<QuoteDecision, string> = {
  approved_all: "Aprovou tudo", approved_partial: "Aprovou parcialmente", rejected: "Recusou", clarification_requested: "Pediu esclarecimento",
};
export const GRANT_SCOPE_LABEL: Record<GrantScope, string> = {
  basic: "Dados básicos do veículo", history: "Dados básicos + histórico de manutenção", documents: "Básico + histórico + documentos",
};
export const CHECKLIST_KIND_LABEL: Record<ChecklistKind, string> = { check_in: "Checklist de entrada", check_out: "Checklist de saída" };
type ChecklistSection = { section: string; items: string[] };
const LAND_CHECKLIST: ChecklistSection[] = [
  { section: "Externo", items: ["Para-choque dianteiro", "Para-choque traseiro", "Laterais e portas", "Teto e capô", "Vidros e para-brisa", "Retrovisores", "Faróis e lanternas"] },
  { section: "Rodas e pneus", items: ["Pneus dianteiros", "Pneus traseiros", "Estepe", "Rodas"] },
  { section: "Interno", items: ["Painel e luzes de alerta", "Bancos", "Tapetes", "Rádio / multimídia", "Ar-condicionado"] },
  { section: "Itens obrigatórios", items: ["Triângulo", "Macaco e chave de roda", "Documento do veículo"] },
];
const WATER_CHECKLIST: ChecklistSection[] = [
  { section: "Casco", items: ["Proa e costado", "Fundo do casco", "Popa e plataforma", "Bujões e drenos"] },
  { section: "Motor e propulsão", items: ["Motor e compartimento", "Hélice ou turbina", "Comandos de direção e acelerador", "Bateria"] },
  { section: "Painel e acabamento", items: ["Painel e luzes de alerta", "Bancos e estofados", "Capa ou toldo", "Som e eletrônicos"] },
  { section: "Segurança e documentos", items: ["Coletes", "Extintor", "Chave e cordão de segurança", "Documento da embarcação", "Carreta"] },
];
const CHARGING_SECTION: ChecklistSection = { section: "Recarga", items: ["Tomada de recarga", "Cabo de recarga"] };
/** Itens padrão do checklist de entrada e saída, conforme o veículo. A oficina pode marcar "não se aplica". */
export function workshopChecklist(type: VehicleType, fuel: string | null): ChecklistSection[] {
  const base = type === "jetski" || type === "boat" ? WATER_CHECKLIST : LAND_CHECKLIST;
  return fuel === "electric" || fuel === "hybrid" ? [...base, CHARGING_SECTION] : base;
}
export const CHECKLIST_ITEM_STATUS: Record<"ok" | "attention" | "damaged" | "na", string> = {
  ok: "OK", attention: "Atenção", damaged: "Avaria", na: "Não se aplica",
};

// ---------- Etapa 4 (admin) ----------
export const PLATFORM_ROLE_LABEL: Record<PlatformRole, string> = {
  user: "Usuário", support: "Suporte", moderator: "Moderação", finance: "Financeiro", admin: "Administrador", super_admin: "Super administrador",
};
export const SUB_STATUS_LABEL: Record<"trialing" | "active" | "past_due" | "canceled" | "expired", string> = {
  trialing: "Em teste", active: "Ativa", past_due: "Em atraso", canceled: "Cancelada", expired: "Expirada",
};
export const PAYMENT_STATUS_LABEL: Record<string, string> = {
  pending: "Pendente", confirmed: "Confirmado", received: "Recebido", overdue: "Vencido", refunded: "Estornado", failed: "Falhou", canceled: "Cancelado",
};
export const DSR_KIND_LABEL: Record<"access" | "correction" | "portability" | "deletion", string> = {
  access: "Acesso aos dados", correction: "Correção", portability: "Portabilidade", deletion: "Exclusão",
};
export const DSR_STATUS_LABEL: Record<"open" | "in_progress" | "completed" | "rejected", string> = {
  open: "Aberto", in_progress: "Em andamento", completed: "Concluído", rejected: "Recusado",
};
export const REPORT_STATUS_LABEL: Record<"open" | "dismissed" | "actioned", string> = { open: "Aberta", dismissed: "Descartada", actioned: "Procedente" };

export const CONSENT_LABEL: Record<string, string> = {
  terms: "Termos de uso", privacy: "Política de privacidade", marketing: "Comunicações de marketing", location_tracking: "Quilometragem automática (GPS ou aparelho)",
  share_history_in_listing: "Mostrar o histórico no anúncio", ai_assistant: "Assistente de sintomas com IA",
};
