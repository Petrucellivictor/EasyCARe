/**
 * Medida de uso do veículo. Carro, moto e demais contam quilômetros; jet ski e lancha contam horas de motor (horímetro).
 * `current_km`, `km_interval` e os outros campos "km" do banco guardam horas quando o veículo é uma embarcação.
 */
import { formatPlate } from "./format";
import type { FuelType, VehicleType } from "./types";

export type UsageUnit = "km" | "h";

const WATERCRAFT: readonly VehicleType[] = ["jetski", "boat"];
export const isWatercraft = (type: VehicleType): boolean => WATERCRAFT.includes(type);
export const usageUnit = (type: VehicleType): UsageUnit => (isWatercraft(type) ? "h" : "km");

/** Só elétrico puro: o híbrido continua com motor a combustão. */
export const isElectric = (v: { fuel: FuelType | null }): boolean => v.fuel === "electric";
/** Tem bateria de tração: elétrico ou híbrido. */
export const hasTractionBattery = (v: { fuel: FuelType | null }): boolean => v.fuel === "electric" || v.fuel === "hybrid";

const nf = new Intl.NumberFormat("pt-BR");

/** "1.250 km" ou "120 h"; sem valor, "—". */
export const formatUsage = (n: number | null | undefined, type: VehicleType): string => (n == null ? "—" : `${nf.format(Math.round(n))} ${usageUnit(type)}`);

/** Quanto falta: "em 500 km", "passou 12 h" ou "agora". */
export function relativeUsage(n: number, type: VehicleType): string {
  const v = Math.round(n);
  return v === 0 ? "agora" : v > 0 ? `em ${formatUsage(v, type)}` : `passou ${formatUsage(-v, type)}`;
}

interface UsageCopy {
  /** Nome da medida, no começo de frase. */ noun: string;
  /** No meio da frase, com artigo: "atualize a quilometragem". */ the: string;
  update: string; updateLong: string; saved: string; savedNoWeekly: string; save: string;
  current: string; panel: string; atService: string; now: string; entry: string; exit: string; right: string; readings: string;
  correct: string; corrected: string; average: string; averageExample: string; perWeek: string; dueBy: string;
  interval: string; severe: string; intervalHelp: string; required: string;
}

export const USAGE_COPY: Record<UsageUnit, UsageCopy> = {
  km: {
    noun: "Quilometragem", the: "a quilometragem",
    update: "Atualizar km", updateLong: "Atualizar quilometragem", save: "Salvar quilometragem",
    saved: "Quilometragem atualizada e previsões recalculadas.", savedNoWeekly: "Quilometragem atualizada, mas a média semanal não foi salva.",
    current: "Quilometragem atual", panel: "Quilometragem no painel", atService: "Quilometragem no serviço", now: "Quilometragem agora",
    entry: "Quilometragem de entrada", exit: "Quilometragem de saída", right: "Quilometragem certa", readings: "Leituras de quilometragem",
    correct: "Corrigir quilometragem", corrected: "Quilometragem corrigida. A leitura anterior continua no histórico.",
    average: "Média de km por semana", averageExample: "Ex.: 400", perWeek: "km por semana", dueBy: "km",
    interval: "A cada (km)", severe: "Uso severo (km)",
    intervalHelp: "Use os valores do manual do seu veículo. O EasyCARe considera o que ocorrer primeiro: km ou tempo.",
    required: "Informe a quilometragem.",
  },
  h: {
    noun: "Horas de motor", the: "as horas de motor",
    update: "Atualizar horas", updateLong: "Atualizar horas de motor", save: "Salvar horas de motor",
    saved: "Horas de motor atualizadas e previsões recalculadas.", savedNoWeekly: "Horas de motor atualizadas, mas a média semanal não foi salva.",
    current: "Horas de motor atuais", panel: "Horas no painel", atService: "Horas de motor no serviço", now: "Horas de motor agora",
    entry: "Horas de motor na entrada", exit: "Horas de motor na saída", right: "Horas certas", readings: "Leituras de horas de motor",
    correct: "Corrigir horas de motor", corrected: "Horas de motor corrigidas. A leitura anterior continua no histórico.",
    average: "Média de horas por semana", averageExample: "Ex.: 3", perWeek: "horas por semana", dueBy: "horas de motor",
    interval: "A cada (horas de motor)", severe: "Uso severo (horas)",
    intervalHelp: "Use os valores do manual da sua embarcação. O EasyCARe considera o que ocorrer primeiro: horas de motor ou tempo.",
    required: "Informe as horas de motor.",
  },
};
export const usageCopy = (type: VehicleType): UsageCopy => USAGE_COPY[usageUnit(type)];

/** Placa ou inscrição em texto corrido, para listas e seletores. */
export const vehicleIdText = (v: { plate: string | null; hull_registration?: string | null; vehicle_type?: VehicleType }): string =>
  v.hull_registration ? `Inscrição ${v.hull_registration}` : v.vehicle_type && isWatercraft(v.vehicle_type) ? "Sem inscrição" : formatPlate(v.plate);

/** Identificação de rua ou da Marinha, como aparece na tela. */
export const idLabel = (type: VehicleType): string => (isWatercraft(type) ? "Inscrição" : "Placa");
