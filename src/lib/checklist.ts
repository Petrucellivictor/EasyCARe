import type { VehicleType } from "./types";

/**
 * Checklist pré-viagem: verificações visuais feitas pelo motorista antes de sair.
 * Não traz valores técnicos (pressão, nível exato): o motorista compara com o
 * manual e com as marcações do próprio veículo.
 */
export type CheckStatus = "ok" | "attention" | "fail" | "na";
export type CheckResult = "ok" | "attention" | "blocked";
export const CHECK_STATUSES: readonly CheckStatus[] = ["ok", "attention", "fail", "na"];
export const CHECK_STATUS_LABEL: Record<CheckStatus, string> = { ok: "OK", attention: "Atenção", fail: "Problema", na: "Não se aplica" };
export const CHECK_RESULT_LABEL: Record<CheckResult, string> = { ok: "Liberado", attention: "Liberado com atenção", blocked: "Não recomendado sair" };

export interface CheckItemDef { key: string; label: string; hint?: string; group: string }

const ALL: (CheckItemDef & { only?: VehicleType[]; except?: VehicleType[] })[] = [
  { key: "pneus", group: "Pneus e rodas", label: "Pneus", hint: "Calibragem conforme a etiqueta do veículo, sem bolhas, cortes ou desgaste além do indicador." },
  { key: "estepe", group: "Pneus e rodas", label: "Estepe, macaco e chave de roda", except: ["motorcycle"] },
  { key: "corrente", group: "Pneus e rodas", label: "Corrente: folga e lubrificação", only: ["motorcycle"] },
  { key: "luzes", group: "Luzes e visibilidade", label: "Faróis, lanternas, setas e luz de freio" },
  { key: "parabrisa", group: "Luzes e visibilidade", label: "Para-brisa, limpadores e água do lavador", except: ["motorcycle"] },
  { key: "retrovisores", group: "Luzes e visibilidade", label: "Retrovisores inteiros e ajustados" },
  { key: "painel", group: "Motor e freios", label: "Nenhuma luz de alerta acesa no painel" },
  { key: "oleo", group: "Motor e freios", label: "Nível do óleo do motor entre as marcas da vareta" },
  { key: "arrefecimento", group: "Motor e freios", label: "Líquido de arrefecimento no nível do reservatório", hint: "Marque “Não se aplica” em motor refrigerado a ar." },
  { key: "fluido_freio", group: "Motor e freios", label: "Fluido de freio no nível do reservatório" },
  { key: "freios", group: "Motor e freios", label: "Freio respondendo normalmente no teste parado" },
  { key: "ar_freio", group: "Motor e freios", label: "Pressão do ar do freio normal no manômetro do painel", only: ["truck", "bus"] },
  { key: "vazamentos", group: "Motor e freios", label: "Sem vazamentos embaixo do veículo" },
  { key: "buzina", group: "Segurança", label: "Buzina funcionando" },
  { key: "cintos", group: "Segurança", label: "Cintos de segurança funcionando", except: ["motorcycle"] },
  { key: "triangulo", group: "Segurança", label: "Triângulo de sinalização", except: ["motorcycle"] },
  { key: "extintor", group: "Segurança", label: "Extintor carregado e dentro da validade", only: ["truck", "bus"] },
  { key: "saidas", group: "Segurança", label: "Portas e saídas de emergência funcionando", only: ["bus"] },
  { key: "capacete", group: "Segurança", label: "Capacete e equipamentos de proteção", only: ["motorcycle"] },
  { key: "carga", group: "Carga e documentos", label: "Carga amarrada e dentro do limite", only: ["truck", "pickup", "van"] },
  { key: "tacografo", group: "Carga e documentos", label: "Tacógrafo funcionando e registro em dia", only: ["truck", "bus"] },
  { key: "documentos", group: "Carga e documentos", label: "Documento do veículo (CRLV) e CNH" },
];

/** Itens do checklist para o tipo de veículo, na ordem de exibição. */
export function checklistFor(type: VehicleType): CheckItemDef[] {
  return ALL.filter((i) => (!i.only || i.only.includes(type)) && !i.except?.includes(type))
    .map(({ key, label, hint, group }) => ({ key, label, hint, group }));
}

/** Mesmo cálculo do banco: qualquer problema bloqueia; atenção libera com ressalva. */
export function checklistResult(statuses: CheckStatus[]): CheckResult | null {
  if (!statuses.some((s) => s !== "na")) return null;
  if (statuses.includes("fail")) return "blocked";
  return statuses.includes("attention") ? "attention" : "ok";
}

export function isCheckStatus(v: unknown): v is CheckStatus {
  return typeof v === "string" && (CHECK_STATUSES as readonly string[]).includes(v);
}
