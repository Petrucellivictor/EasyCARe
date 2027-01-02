import type { FuelType, VehicleType } from "./types";
import { hasTractionBattery, isElectric, isWatercraft } from "./usage";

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

type LandItem = CheckItemDef & { only?: VehicleType[]; except?: VehicleType[]; energy?: "combustion" | "traction_battery" };
const LAND: LandItem[] = [
  { key: "pneus", group: "Pneus e rodas", label: "Pneus", hint: "Calibragem conforme a etiqueta do veículo, sem bolhas, cortes ou desgaste além do indicador." },
  { key: "estepe", group: "Pneus e rodas", label: "Estepe, macaco e chave de roda", except: ["motorcycle"] },
  { key: "corrente", group: "Pneus e rodas", label: "Corrente: folga e lubrificação", only: ["motorcycle"] },
  { key: "luzes", group: "Luzes e visibilidade", label: "Faróis, lanternas, setas e luz de freio" },
  { key: "parabrisa", group: "Luzes e visibilidade", label: "Para-brisa, limpadores e água do lavador", except: ["motorcycle"] },
  { key: "retrovisores", group: "Luzes e visibilidade", label: "Retrovisores inteiros e ajustados" },
  { key: "painel", group: "Motor e freios", label: "Nenhuma luz de alerta acesa no painel" },
  { key: "oleo", group: "Motor e freios", label: "Nível do óleo do motor entre as marcas da vareta", energy: "combustion" },
  { key: "arrefecimento", group: "Motor e freios", label: "Líquido de arrefecimento no nível do reservatório", hint: "Marque “Não se aplica” em motor refrigerado a ar." },
  { key: "fluido_freio", group: "Motor e freios", label: "Fluido de freio no nível do reservatório" },
  { key: "freios", group: "Motor e freios", label: "Freio respondendo normalmente no teste parado" },
  { key: "ar_freio", group: "Motor e freios", label: "Pressão do ar do freio normal no manômetro do painel", only: ["truck", "bus"] },
  { key: "carga_bateria", group: "Motor e freios", label: "Carga da bateria suficiente para o trajeto", hint: "Conte também o caminho até o ponto de recarga.", energy: "traction_battery" },
  { key: "tomada", group: "Motor e freios", label: "Cabo de recarga desconectado e tampa fechada", energy: "traction_battery" },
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

const WATER: (CheckItemDef & { only?: VehicleType[] })[] = [
  { key: "casco", group: "Casco", label: "Casco sem trincas, furos ou batidas" },
  { key: "bujoes", group: "Casco", label: "Bujões e drenos fechados" },
  { key: "porao", group: "Casco", label: "Porão seco e bomba de porão funcionando", only: ["boat"] },
  { key: "propulsao", group: "Motor e propulsão", label: "Hélice ou turbina livre, sem linha, plástico ou amassados" },
  { key: "oleo_nautico", group: "Motor e propulsão", label: "Óleo do motor no nível indicado no manual", hint: "Marque “Não se aplica” em motor elétrico." },
  { key: "combustivel", group: "Motor e propulsão", label: "Combustível para ida, volta e reserva", hint: "Em embarcação elétrica, confira a carga da bateria." },
  { key: "cheiro", group: "Motor e propulsão", label: "Sem cheiro nem vazamento de combustível", hint: "Ventile o compartimento do motor antes da partida." },
  { key: "refrigeracao", group: "Motor e propulsão", label: "Água de refrigeração saindo depois da partida" },
  { key: "direcao", group: "Motor e propulsão", label: "Direção e acelerador livres e respondendo" },
  { key: "bateria", group: "Motor e propulsão", label: "Bateria carregada e terminais firmes" },
  { key: "coletes", group: "Segurança", label: "Coletes para todas as pessoas a bordo, no tamanho certo" },
  { key: "cordao", group: "Segurança", label: "Cordão de segurança preso ao condutor", hint: "Ele desliga o motor se a pessoa cair na água." },
  { key: "extintor_nautico", group: "Segurança", label: "Extintor carregado e dentro da validade" },
  { key: "ancora", group: "Segurança", label: "Âncora, cabo e boia a bordo", only: ["boat"] },
  { key: "luzes_nav", group: "Segurança", label: "Luzes de navegação e buzina funcionando", only: ["boat"] },
  { key: "tempo", group: "Navegação e documentos", label: "Previsão do tempo e maré conferidas" },
  { key: "aviso", group: "Navegação e documentos", label: "Alguém em terra sabe o destino e a hora de volta" },
  { key: "docs_nauticos", group: "Navegação e documentos", label: "Documento da embarcação e habilitação náutica a bordo" },
];

/** Itens do checklist para o veículo, na ordem de exibição. */
export function checklistFor(type: VehicleType, fuel: FuelType | null = null): CheckItemDef[] {
  const items: LandItem[] = isWatercraft(type) ? WATER : LAND;
  return items.filter((i) => (!i.only || i.only.includes(type)) && !i.except?.includes(type)
    && !(i.energy === "combustion" && isElectric({ fuel })) && !(i.energy === "traction_battery" && !hasTractionBattery({ fuel })))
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
