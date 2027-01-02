import { z } from "zod";
import { FUEL_TYPES, TRANSMISSIONS, VEHICLE_TYPES } from "@/lib/validation";
import { parseMoney } from "@/lib/form-numbers";
import { isWatercraft } from "@/lib/usage";
import type { FuelType, VehicleType } from "@/lib/types";

/** Regras puras dos classificados: identificação do veículo, filtros, contato e indicador do histórico. */

export const MAX_LISTING_PHOTOS = 12;
export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
export const MAX_VERIFICATION_DOC_BYTES = 10 * 1024 * 1024;
export const MAX_COMPARE = 3;
export const PAGE_SIZE = 12;

export const UFS = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"] as const;
export const CONDITIONS = ["new", "excellent", "good", "fair", "needs_repair"] as const;
export type ListingCondition = (typeof CONDITIONS)[number];
export const CONDITION_LABEL: Record<ListingCondition, string> = {
  new: "Novo, sem uso", excellent: "Excelente", good: "Bom", fair: "Com marcas de uso", needs_repair: "Precisa de reparos",
};
export const LISTING_STATUSES = ["draft", "pending_verification", "published", "paused", "sold", "removed"] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];
export const LISTING_STATUS_LABEL: Record<ListingStatus, string> = {
  draft: "Rascunho", pending_verification: "Em análise", published: "Publicado", paused: "Pausado", sold: "Vendido", removed: "Removido",
};
export const REPORT_KINDS = ["fraud", "wrong_info", "sold", "inappropriate", "duplicate", "other"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];
export const REPORT_KIND_LABEL: Record<ReportKind, string> = {
  fraud: "Suspeita de golpe ou fraude", wrong_info: "Informações falsas ou enganosas", sold: "Veículo já vendido",
  inappropriate: "Conteúdo ofensivo ou impróprio", duplicate: "Anúncio repetido", other: "Outro motivo",
};
export const SORTS = ["recent", "price_asc", "price_desc", "km_asc", "year_desc"] as const;
export type ListingSort = (typeof SORTS)[number];
export const SORT_LABEL: Record<ListingSort, string> = {
  recent: "Mais recentes", price_asc: "Menor preço", price_desc: "Maior preço", km_asc: "Menor km", year_desc: "Mais novos (ano)",
};
/** Nome da ordenação na unidade do tipo escolhido: embarcação conta horas de motor. */
export const sortLabel = (s: ListingSort, tipo: VehicleType | null): string => (s === "km_asc" && tipo && isWatercraft(tipo) ? "Menos horas" : SORT_LABEL[s]);
/** Troca de tipo: o limite de uso digitado em km não vale para horas de motor, nem o contrário. */
export const changeType = (f: ListingFilters, tipo: VehicleType | null): Partial<ListingFilters> => {
  const water = (t: VehicleType | null) => t !== null && isWatercraft(t);
  return { tipo, pagina: 1, ...(water(tipo) === water(f.tipo) ? {} : { kmMax: null }) };
};
/** Texto do selo. Precisa deixar claro que não é vistoria nem consulta oficial. */
export const VERIFIED_SHORT = "Documentos analisados";
export const VERIFIED_TEXT =
  "A equipe do EasyCARe analisou o documento, o RENAVAM, o chassi e a placa enviados pelo vendedor. Não é uma consulta oficial ao Detran, não substitui vistoria e não é garantia mecânica.";
export const verifiedText = (type: VehicleType): string => (isWatercraft(type)
  ? "A equipe do EasyCARe analisou o título de inscrição da embarcação (TIE ou TIEM) e a inscrição enviados pelo vendedor. Não é uma consulta oficial à Marinha, não substitui vistoria e não é garantia mecânica."
  : VERIFIED_TEXT);

// ---------- RENAVAM e chassi ----------

export function normalizeRenavam(v: unknown): string {
  const digits = String(v ?? "").replace(/\D/g, "");
  return digits.length >= 9 && digits.length < 11 ? digits.padStart(11, "0") : digits;
}
/** RENAVAM: 11 dígitos com verificador módulo 11 (os antigos, de 9 dígitos, recebem zeros à esquerda). */
export function isValidRenavam(v: unknown): boolean {
  const r = normalizeRenavam(v);
  if (!/^\d{11}$/.test(r) || /^(\d)\1{10}$/.test(r)) return false;
  const weights = [3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const sum = weights.reduce((a, w, i) => a + w * Number(r[i]), 0);
  const digit = (sum * 10) % 11;
  return (digit === 10 ? 0 : digit) === Number(r[10]);
}
export function normalizeVin(v: unknown): string {
  return String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}
/** Chassi (VIN): 17 caracteres, sem I, O e Q. O dígito verificador não é obrigatório no Brasil. */
export function isValidVin(v: unknown): boolean {
  const s = normalizeVin(v);
  return /^[A-HJ-NPR-Z0-9]{17}$/.test(s) && !/^(.)\1{16}$/.test(s);
}

export const verificationSchema = z.object({
  renavam: z.unknown().refine(isValidRenavam, "RENAVAM inválido. Confira os 11 números do documento.").transform(normalizeRenavam),
  chassis: z.unknown().refine(isValidVin, "Chassi inválido. São 17 letras e números, sem I, O ou Q.").transform(normalizeVin),
});

/** Número do casco: o formato varia, então só a limpeza e o tamanho são conferidos aqui. Quem analisa compara com o documento. */
export const watercraftVerificationSchema = z.object({
  hull_number: z.unknown().transform((v) => String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "")).refine((s) => s === "" || (s.length >= 4 && s.length <= 30), "Número do casco inválido. Copie como está no documento ou deixe em branco."),
});

// ---------- Formulário do anúncio ----------

const emptyToNull = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
/** Telefone brasileiro só com números (DDD + 8 ou 9 dígitos). Aceita +55 na frente. */
export function normalizePhone(v: unknown): string | null {
  const d = String(v ?? "").replace(/\D/g, "");
  if (!d) return null;
  return d.length > 11 && d.startsWith("55") ? d.slice(2) : d;
}

export const listingSchema = z.object({
  title: z.string().trim().min(5, "O título precisa de pelo menos 5 letras.").max(120, "Título muito longo (até 120)."),
  price_cents: z.unknown().transform((v, ctx) => {
    const p = parseMoney(typeof v === "string" ? v : null, { required: "Informe o preço (mínimo R$ 100,00).", maxCents: Number.MAX_SAFE_INTEGER });
    if (p.value !== null) return p.value;
    ctx.addIssue({ code: "custom", message: p.error });
    return z.NEVER;
  }).pipe(z.number().int().min(10_000, "Informe o preço (mínimo R$ 100,00).").max(10_000_000_000, "Preço acima do limite.")),
  description: z.preprocess(emptyToNull, z.string().max(5000, "Descrição muito longa (até 5.000 letras).").nullable()),
  condition: z.enum(CONDITIONS, { error: "Escolha o estado de conservação." }),
  city: z.string().trim().min(2, "Informe a cidade.").max(80),
  state: z.enum(UFS, { error: "Escolha o estado (UF)." }),
  contact_name: z.string().trim().min(2, "Informe o nome para contato.").max(80),
  contact_phone: z.preprocess(normalizePhone, z.string().regex(/^[1-9]\d{9,10}$/, "Telefone inválido. Use DDD e número.").nullable()),
  contact_email: z.preprocess((v) => emptyToNull(v)?.toLowerCase() ?? null, z.email("E-mail de contato inválido.").max(160).nullable()),
  contact_whatsapp: z.preprocess((v) => v === "on" || v === true, z.boolean()),
  show_maintenance_history: z.preprocess((v) => v === "on" || v === true, z.boolean()),
}).refine((v) => v.contact_phone || v.contact_email, { message: "Informe um telefone ou um e-mail para contato.", path: ["contact_phone"] })
  .transform((v) => ({ ...v, contact_whatsapp: v.contact_whatsapp && v.contact_phone !== null }));

export const messageSchema = z.object({
  name: z.string().trim().min(2, "Informe seu nome.").max(80),
  reply_contact: z.string().trim().max(160).refine(
    (v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) || /^[1-9]\d{9,10}$/.test(normalizePhone(v) ?? ""), "Informe um telefone com DDD ou um e-mail para a resposta."),
  body: z.string().trim().min(10, "Escreva pelo menos 10 letras.").max(1000, "Mensagem muito longa (até 1.000 letras)."),
});
export const reportSchema = z.object({
  kind: z.enum(REPORT_KINDS, { error: "Escolha o motivo." }),
  reason: z.string().trim().max(1000),
}).refine((v) => v.kind !== "other" || v.reason.length >= 10, { message: "Conte o que aconteceu (mínimo 10 letras).", path: ["reason"] });

export function formatPhone(d: string): string {
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
}
export function whatsappUrl(phone: string, title: string): string {
  return `https://wa.me/55${phone}?text=${encodeURIComponent(`Olá! Vi o anúncio "${title}" no EasyCARe e tenho interesse.`)}`;
}
/** Resposta do vendedor: e-mail vira mailto, telefone vira WhatsApp. */
export function replyLink(contact: string, title: string): { href: string; label: string } | null {
  if (/^[^@\s?&]+@[^@\s?&]+\.[^@\s?&]+$/.test(contact)) return { href: `mailto:${contact}?subject=${encodeURIComponent(title)}`, label: "Responder por e-mail" };
  const p = normalizePhone(contact);
  return p && /^[1-9]\d{9,10}$/.test(p) ? { href: `https://wa.me/55${p}`, label: "Responder no WhatsApp" } : null;
}

// ---------- Filtros da busca ----------

export type RawParams = Record<string, string | string[] | undefined>;
export interface ListingFilters {
  tipo: VehicleType | null; q: string; precoMin: number | null; precoMax: number | null; anoMin: number | null; anoMax: number | null;
  kmMax: number | null; uf: string; cidade: string; combustivel: FuelType | null; ordem: ListingSort; pagina: number;
}
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const oneOf = <T extends string>(list: readonly T[], v: string): T | null => list.find((x) => x === v) ?? null;
/** "80.000" ou "R$ 80.000,00" → 80000. Fora da faixa é ignorado. */
function int(v: string, max: number): number | null {
  const d = v.replace(/,\d{1,2}$/, "").replace(/\D/g, "");
  if (!d) return null;
  const n = Number(d);
  return Number.isSafeInteger(n) && n >= 0 && n <= max ? n : null;
}

export function parseFilters(sp: RawParams): ListingFilters {
  return {
    tipo: oneOf(VEHICLE_TYPES, one(sp.tipo)),
    q: one(sp.q).trim().slice(0, 100),
    precoMin: int(one(sp.precoMin), 100_000_000), precoMax: int(one(sp.precoMax), 100_000_000),
    anoMin: int(one(sp.anoMin), 2101), anoMax: int(one(sp.anoMax), 2101),
    kmMax: int(one(sp.kmMax), 5_000_000),
    uf: oneOf(UFS, one(sp.uf).toUpperCase()) ?? "",
    cidade: one(sp.cidade).trim().slice(0, 80),
    combustivel: oneOf(FUEL_TYPES, one(sp.combustivel)),
    ordem: oneOf(SORTS, one(sp.ordem)) ?? "recent",
    pagina: Math.min(Math.max(int(one(sp.pagina), 100_000) ?? 1, 1), 5000),
  };
}
/** Parâmetros de `search_listings`. Preço digitado em reais vira centavos. */
export function filtersToRpc(f: ListingFilters) {
  return {
    p_type: f.tipo, p_q: f.q || null, p_price_min: f.precoMin === null ? null : f.precoMin * 100, p_price_max: f.precoMax === null ? null : f.precoMax * 100,
    p_year_min: f.anoMin, p_year_max: f.anoMax, p_km_max: f.kmMax, p_state: f.uf || null, p_city: f.cidade || null, p_fuel: f.combustivel,
    p_sort: f.ordem, p_limit: PAGE_SIZE, p_offset: (f.pagina - 1) * PAGE_SIZE,
  };
}
/** Endereço com os filtros ativos (sem valores vazios ou padrão). */
export function filtersToQuery(f: ListingFilters, change: Partial<ListingFilters> = {}): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...f, ...change })) {
    if (v === null || v === "" || (k === "ordem" && v === "recent") || (k === "pagina" && v === 1)) continue;
    p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : "";
}
export function activeFilterCount(f: ListingFilters): number {
  return [f.tipo, f.q, f.precoMin, f.precoMax, f.anoMin, f.anoMax, f.kmMax, f.uf, f.cidade, f.combustivel].filter((v) => v !== null && v !== "").length;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
/** Lista de até 3 anúncios para comparar, sem repetir. */
export function parseCompareIds(v: string | string[] | undefined): string[] {
  return [...new Set(one(v).split(",").map((x) => x.trim().toLowerCase()).filter(isUuid))].slice(0, MAX_COMPARE);
}

// ---------- Leitura do que o banco devolve ----------

const vehicleType = z.enum(VEHICLE_TYPES);
const fuel = z.enum(FUEL_TYPES).nullable();
const transmission = z.enum(TRANSMISSIONS).nullable();
const condition = z.enum(CONDITIONS).nullable();

const cardSchema = z.object({
  id: z.string(), title: z.string(), price_cents: z.number(), city: z.string(), state: z.string(), condition, is_verified: z.boolean(), is_demo: z.boolean(),
  published_at: z.string().nullable(), vehicle_type: vehicleType, make_name: z.string(), model_name: z.string(), version_name: z.string().nullable(),
  manufacture_year: z.number().nullable(), model_year: z.number().nullable(), fuel, transmission, current_km: z.number(),
  cover_photo_id: z.string().nullable(), photo_count: z.number(), has_history: z.boolean(), total: z.number(),
});
export type ListingCardData = z.infer<typeof cardSchema>;
export const parseCards = (data: unknown): ListingCardData[] => z.array(cardSchema).parse(data ?? []);

const detailSchema = z.object({
  id: z.string(), status: z.enum(LISTING_STATUSES), title: z.string(), price_cents: z.number(), description: z.string().nullable(), condition,
  city: z.string(), state: z.string(), is_verified: z.boolean(), verified_at: z.string().nullable(), is_demo: z.boolean(), published_at: z.string().nullable(),
  show_history: z.boolean(), has_phone: z.boolean(), has_whatsapp: z.boolean(), has_email: z.boolean(), is_own: z.boolean(), photos: z.array(z.string()),
  vehicle: z.object({
    vehicle_type: vehicleType, make_name: z.string(), model_name: z.string(), version_name: z.string().nullable(), manufacture_year: z.number().nullable(),
    model_year: z.number().nullable(), engine: z.string().nullable(), fuel, transmission, category: z.string().nullable(), color: z.string().nullable(),
    current_km: z.number(), current_km_updated_at: z.string(), plate: z.string().nullable(), hull_registration: z.string().nullish(),
  }),
});
export type ListingDetailData = z.infer<typeof detailSchema>;
export const parseDetail = (data: unknown): ListingDetailData | null => (data == null ? null : detailSchema.parse(data));

const historySchema = z.object({
  services: z.number(), preventive: z.number(), by_workshop: z.number(), via_platform: z.number(),
  first_date: z.string().nullable(), last_date: z.string().nullable(), largest_gap_days: z.number(), km_issues: z.number(),
  km_corrections: z.array(z.object({ corrected_at: z.string(), from_km: z.number().nullable(), to_km: z.number() })).default([]),
});
export type HistorySummary = z.infer<typeof historySchema>;
export function parseHistory(data: unknown): HistorySummary | null {
  const r = historySchema.safeParse(data);
  return r.success ? r.data : null;
}

const contactSchema = z.object({ name: z.string().nullable(), phone: z.string().nullable(), whatsapp: z.boolean(), email: z.string().nullable() });
export type ListingContact = z.infer<typeof contactSchema>;
export function parseContact(data: unknown): ListingContact | null {
  const r = contactSchema.safeParse(data);
  return r.success ? r.data : null;
}

export function yearsLabel(v: { manufacture_year: number | null; model_year: number | null }): string {
  if (v.manufacture_year && v.model_year) return `${v.manufacture_year}/${v.model_year}`;
  return String(v.model_year ?? v.manufacture_year ?? "Não informado");
}

// ---------- Indicador do histórico preventivo ----------

export interface HistoryIndicator {
  level: "none" | "few" | "regular" | "gaps";
  regularityLabel: string;
  regularityText: string;
  /** 0 a 100: serviços ligados a itens do plano preventivo. */
  preventiveShare: number | null;
}
const months = (days: number) => {
  const m = Math.max(1, Math.round(days / 30.4));
  return `${m} ${m === 1 ? "mês" : "meses"}`;
};
/**
 * Critério de regularidade: com 3 ou mais serviços, "regular" quando nunca passou
 * mais de 12 meses sem serviço registrado, contando até hoje. É um critério do
 * EasyCARe sobre os registros, não um intervalo técnico do fabricante.
 */
export function historyIndicator(h: HistorySummary): HistoryIndicator {
  if (h.services === 0) return { level: "none", regularityLabel: "Sem registros", regularityText: "O vendedor ainda não registrou serviços.", preventiveShare: null };
  const preventiveShare = Math.round((h.preventive / h.services) * 100);
  if (h.services < 3) return { level: "few", regularityLabel: "Poucos registros", regularityText: "Com menos de 3 serviços não dá para avaliar a regularidade.", preventiveShare };
  const gap = `Maior período sem serviço registrado: ${months(h.largest_gap_days)}.`;
  return h.largest_gap_days <= 366
    ? { level: "regular", regularityLabel: "Regular", regularityText: gap, preventiveShare }
    : { level: "gaps", regularityLabel: "Com intervalos longos", regularityText: gap, preventiveShare };
}
