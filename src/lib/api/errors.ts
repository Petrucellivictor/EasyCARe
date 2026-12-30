/** Códigos estáveis da API: o texto pode mudar, o código não. */
export const API_ERRORS = {
  invalid_key: [401, "Chave ausente, inválida ou revogada."],
  expired_key: [401, "A chave expirou. Crie outra no EasyCARe."],
  invalid_token: [401, "Token do aparelho ausente ou inválido."],
  plan_required: [403, "O plano atual da conta não inclui a API."],
  insufficient_scope: [403, "A chave não tem permissão para esta operação."],
  source_disabled: [403, "Esta fonte está desligada no EasyCARe."],
  not_found: [404, "Recurso não encontrado."],
  idempotency_conflict: [409, "Esta Idempotency-Key já foi usada com outros dados."],
  invalid_request: [400, "Requisição inválida."],
  payload_too_large: [413, "O corpo da requisição é grande demais."],
  km_decrease: [422, "A quilometragem é menor que a atual do veículo."],
  implausible: [422, "O valor é maior do que o veículo poderia ter rodado nesse tempo."],
  future_date: [422, "A data está no futuro."],
  vehicle_archived: [422, "O veículo está arquivado."],
  rate_limited: [429, "Limite de requisições por minuto atingido."],
  internal_error: [500, "Erro interno. Tente novamente."],
} as const satisfies Record<string, readonly [number, string]>;
export type ApiErrorCode = keyof typeof API_ERRORS;
export const isApiErrorCode = (v: unknown): v is ApiErrorCode => typeof v === "string" && Object.hasOwn(API_ERRORS, v);
