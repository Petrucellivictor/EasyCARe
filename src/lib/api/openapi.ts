import { API_ERRORS } from "./errors";

const ref = (n: string) => ({ $ref: `#/components/schemas/${n}` });
const json = (schema: object) => ({ content: { "application/json": { schema } } });
const nullable = (type: string, extra: object = {}) => ({ type: [type, "null"], ...extra });
const errors = (...status: number[]) => Object.fromEntries(status.map((s) => [String(s), { description: Object.entries(API_ERRORS).filter(([, [st]]) => st === s).map(([c]) => c).join(", "), ...json(ref("Error")) }]));
const idParam = { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } };
const paging = [
  { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 50 } },
  { name: "cursor", in: "query", description: "Valor de next_cursor da página anterior.", schema: { type: "string" } },
];
const list = (item: string) => ({ type: "object", required: ["data", "next_cursor"], properties: { data: { type: "array", items: ref(item) }, next_cursor: nullable("string") } });

export function openApiDocument(appUrl: string) {
  return {
    openapi: "3.1.0",
    info: { title: "EasyCARe API", version: "1.0.0", description: "Consulta de veículos, previsões e histórico, e envio de quilometragem. Disponível no plano Frota Pro. O envio por aparelho (/telemetry) usa um token próprio e vale para qualquer plano." },
    servers: [{ url: new URL("/api/v1", appUrl).toString() }],
    security: [{ apiKey: [] }],
    paths: {
      "/vehicles": { get: { operationId: "listVehicles", summary: "Lista os veículos da conta", description: "Escopo: read", parameters: [...paging, { name: "archived", in: "query", schema: { type: "boolean", default: false } }], responses: { 200: { description: "Veículos", ...json(list("Vehicle")) }, ...errors(400, 401, 403, 429) } } },
      "/vehicles/{id}": { get: { operationId: "getVehicle", summary: "Mostra um veículo", description: "Escopo: read", parameters: [idParam], responses: { 200: { description: "Veículo", ...json({ type: "object", properties: { data: ref("Vehicle") } }) }, ...errors(401, 403, 404, 429) } } },
      "/vehicles/{id}/maintenance": { get: { operationId: "listForecasts", summary: "Previsões do plano de manutenção", description: "Escopo: read. Só itens com intervalo configurado.", parameters: [idParam], responses: { 200: { description: "Previsões", ...json({ type: "object", properties: { data: { type: "array", items: ref("Forecast") } } }) }, ...errors(401, 403, 404, 429) } } },
      "/vehicles/{id}/records": { get: { operationId: "listRecords", summary: "Histórico de serviços", description: "Escopo: read. Do mais recente para o mais antigo, sem os anulados.", parameters: [idParam, ...paging], responses: { 200: { description: "Serviços", ...json(list("Record")) }, ...errors(400, 401, 403, 404, 429) } } },
      "/vehicles/{id}/odometer": { post: { operationId: "addOdometer", summary: "Envia a quilometragem do painel", description: "Escopo: write:odometer. As previsões são recalculadas. Em jet ski e lancha (usage_unit = hour), odometer_km recebe horas de motor.", parameters: [idParam],
        requestBody: { required: true, ...json({ type: "object", required: ["odometer_km"], additionalProperties: false, properties: { odometer_km: { type: "integer", minimum: 0, maximum: 5000000 }, read_at: { type: "string", format: "date-time" } } }) },
        responses: { 201: { description: "Leitura gravada", ...json({ type: "object", properties: { data: { type: "object", properties: { reading_id: { type: "integer" }, vehicle_id: { type: "string", format: "uuid" }, odometer_km: { type: "integer" }, previous_odometer_km: { type: "integer" }, read_at: { type: "string", format: "date-time" } } } } }) }, ...errors(400, 401, 403, 404, 413, 422, 429) } } },
      "/telemetry": { post: { operationId: "sendTelemetry", summary: "Envio de rastreador ou leitor OBD-II", description: "Usa o token do aparelho, não a chave da API. Envie a leitura do painel (odometer_km) ou a distância do trajeto (distance_km). Repetir a mesma Idempotency-Key devolve o primeiro resultado.",
        security: [{ deviceToken: [] }], parameters: [{ name: "Idempotency-Key", in: "header", required: true, schema: { type: "string", minLength: 8, maxLength: 100 } }],
        requestBody: { required: true, ...json({ type: "object", additionalProperties: false, properties: { odometer_km: { type: "number", minimum: 0, maximum: 5000000 }, distance_km: { type: "number", exclusiveMinimum: 0, maximum: 2000 }, started_at: { type: "string", format: "date-time" }, ended_at: { type: "string", format: "date-time" } }, oneOf: [{ required: ["odometer_km"] }, { required: ["distance_km"] }] }) },
        responses: { 200: { description: "Envio repetido: resultado original", ...json(ref("TelemetryResult")) }, 201: { description: "Aceito", ...json(ref("TelemetryResult")) }, ...errors(400, 401, 403, 409, 413, 422, 429) } } },
    },
    components: {
      securitySchemes: { apiKey: { type: "http", scheme: "bearer", description: "Chave ec_live_… criada em Frota, Integrações." }, deviceToken: { type: "http", scheme: "bearer", description: "Token ec_tel_… do aparelho." } },
      schemas: {
        Error: { type: "object", required: ["error"], properties: { error: { type: "object", required: ["code", "message"], properties: { code: { type: "string", enum: Object.keys(API_ERRORS) }, message: { type: "string" }, details: { type: "object" } } } } },
        Vehicle: { type: "object", properties: { id: { type: "string", format: "uuid" }, type: { type: "string", enum: ["car", "motorcycle", "pickup", "van", "truck", "bus", "jetski", "boat", "other"] }, make: { type: "string" }, model: { type: "string" }, version: nullable("string"), manufacture_year: nullable("integer"), model_year: nullable("integer"), engine: nullable("string"), fuel: nullable("string"), plate: nullable("string"), hull_registration: nullable("string", { description: "Inscrição na Marinha, só em jet ski e lancha." }), color: nullable("string"), odometer_km: { type: "integer", description: "Na unidade de usage_unit: quilômetros ou horas de motor." }, usage_unit: { type: "string", enum: ["km", "hour"] }, odometer_updated_at: { type: "string", format: "date-time" }, archived: { type: "boolean" }, created_at: { type: "string", format: "date-time" } } },
        Forecast: { type: "object", properties: { code: { type: "string" }, name: { type: "string" }, system: { type: "string" }, status: { type: "string", enum: ["ok", "scheduled", "soon", "urgent", "overdue", "needs_baseline"] }, due_by: nullable("string", { enum: ["km", "time", null] }), due_km: nullable("integer"), due_date: nullable("string", { format: "date" }), remaining_km: nullable("integer"), remaining_days: nullable("integer"), computed_at: nullable("string", { format: "date-time" }) } },
        Record: { type: "object", properties: { id: { type: "string", format: "uuid" }, title: { type: "string" }, performed_at: { type: "string", format: "date" }, odometer_km: { type: "integer" }, performed_by: { type: "string", enum: ["self", "workshop", "third_party"] }, labor_cost_cents: { type: "integer" }, parts_cost_cents: { type: "integer" }, total_cost_cents: { type: "integer" }, items: { type: "array", items: { type: "object", properties: { code: { type: "string" }, name: { type: "string" } } } }, created_at: { type: "string", format: "date-time" } } },
        TelemetryResult: { type: "object", properties: { data: { type: "object", properties: { added_km: { type: "integer" }, odometer_km: { type: "integer" }, replayed: { type: "boolean" } } } } },
      },
    },
  };
}
