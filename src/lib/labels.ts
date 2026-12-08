import type { MaintenanceStatus, RecommendationSource, ConfidenceLevel } from "@/lib/maintenance/engine";
import type { DocumentType, FuelType, OrgRole, PerformerType, TransmissionType, UsageType, VehicleSystem, VehicleType } from "@/lib/types";

export const VEHICLE_TYPE_LABEL: Record<VehicleType, string> = {
  car: "Carro", motorcycle: "Moto", pickup: "Picape", van: "Van / utilitário", truck: "Caminhão", bus: "Ônibus", other: "Outro",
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
  suspension_steering: "Suspensão e direção", electrical: "Elétrica", tires: "Pneus", other: "Outros",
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
