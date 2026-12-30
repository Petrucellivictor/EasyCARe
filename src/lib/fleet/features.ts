import type { Plan } from "@/lib/types";

/** Recursos pagos da frota. A checagem que vale é a do banco (org_has_feature); aqui é só para montar a tela. */
export type FleetFeature = "fleet_dashboard" | "drivers" | "report_export" | "kpis" | "audit" | "api";

export function hasFeature(plan: Pick<Plan, "features"> | null | undefined, key: FleetFeature): boolean {
  return plan?.features?.[key] === true;
}

export const FEATURE_INFO: Record<FleetFeature, { title: string; plans: string; description: string; points: string[] }> = {
  fleet_dashboard: {
    title: "Painel de frota", plans: "Frota e Frota Pro",
    description: "Todos os veículos em uma tela, com o que está vencido primeiro.",
    points: ["Fila do que está vencido ou urgente", "Quem está na oficina ou parado pelo checklist", "Custo por veículo, por km e por mês"],
  },
  drivers: {
    title: "Gestão de motoristas", plans: "Frota e Frota Pro",
    description: "Saiba quem está com cada veículo e quando a CNH vence.",
    points: ["Histórico de quem dirigiu cada veículo", "Aviso de CNH 30 e 7 dias antes, e no dia", "Regra para o motorista registrar só nos veículos dele"],
  },
  report_export: {
    title: "Exportação consolidada", plans: "Frota e Frota Pro",
    description: "Baixe a frota inteira em uma planilha.",
    points: ["Situação e custos de cada veículo", "Abre no Excel e no Google Planilhas"],
  },
  kpis: {
    title: "Indicadores de desempenho", plans: "Frota Pro",
    description: "Pontualidade da manutenção, serviços do plano e custo médio por km.",
    points: ["Calculados só com os seus registros", "Mostram a base usada em cada número"],
  },
  audit: {
    title: "Auditoria da conta", plans: "Frota Pro",
    description: "Quem fez o quê e quando, em português claro.",
    points: ["Filtros por pessoa, assunto e período", "O registro não pode ser editado nem apagado"],
  },
  api: {
    title: "API e chaves de acesso", plans: "Frota Pro",
    description: "Ligue o EasyCARe ao sistema da sua empresa.",
    points: ["Consulta de veículos, previsões e histórico", "Envio de quilometragem", "Chaves com validade, limite de uso e revogação"],
  },
};
