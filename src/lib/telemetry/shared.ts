/** Versão do texto de autorização mostrado na tela (gravada no consentimento). */
export const LOCATION_CONSENT_VERSION = "2026-12-30";
export const DEVICE_KINDS = ["tracker", "obd2", "oem_api"] as const;
export type DeviceKind = (typeof DEVICE_KINDS)[number];
export const SOURCE_KIND_LABEL: Record<DeviceKind | "phone_gps", string> = {
  tracker: "Rastreador", obd2: "Leitor OBD-II", oem_api: "Sistema da montadora", phone_gps: "Viagem pelo celular",
};

/** Motivos de recusa do banco, em português. */
export const TELEMETRY_ERROR: Record<string, string> = {
  invalid_request: "Dados inválidos.",
  km_decrease: "A quilometragem enviada é menor que a atual do veículo.",
  implausible: "O valor é maior do que o veículo poderia ter rodado nesse tempo. Se a quilometragem do cadastro estiver errada, corrija pelo painel do veículo.",
  future_date: "O horário enviado está no futuro.",
  vehicle_archived: "O veículo está arquivado.",
  source_disabled: "Esta fonte está desligada.",
  idempotency_conflict: "Já recebemos outro envio com esta mesma chave e dados diferentes.",
  rate_limited: "Muitos envios em pouco tempo. Aguarde um minuto.",
};
export const telemetryError = (code: string | null | undefined) => TELEMETRY_ERROR[code ?? ""] ?? "Não foi possível registrar.";
