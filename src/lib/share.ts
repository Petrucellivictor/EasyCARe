import { z } from "zod";

/** Validades oferecidas para o link do histórico (dias). O banco aceita até 180. */
export const SHARE_DURATIONS = [7, 30, 90] as const;
export type ShareDuration = (typeof SHARE_DURATIONS)[number];

const record = z.object({
  performed_at: z.string(),
  km: z.number(),
  title: z.string(),
  performer_type: z.enum(["self", "workshop", "third_party"]),
  provider_name: z.string().nullable(),
  via_workshop_order: z.boolean(),
  total_cost_cents: z.number().nullable(),
  items: z.array(z.string()),
  parts: z.array(z.object({ name: z.string(), brand: z.string().nullable() })),
});
export type SharedRecord = z.infer<typeof record>;

const okReport = z.object({
  status: z.literal("ok"),
  expires_at: z.string(),
  include_costs: z.boolean(),
  is_demo: z.boolean(),
  vehicle: z.object({
    vehicle_type: z.enum(["car", "motorcycle", "pickup", "van", "truck", "bus", "jetski", "boat", "other"]),
    make_name: z.string(),
    model_name: z.string(),
    version_name: z.string().nullable(),
    manufacture_year: z.number().nullable(),
    model_year: z.number().nullable(),
    fuel: z.enum(["gasoline", "ethanol", "flex", "diesel", "cng", "electric", "hybrid", "other"]).nullable(),
    transmission: z.enum(["manual", "automatic", "automated", "cvt", "dct", "other"]).nullable(),
    current_km: z.number(),
    current_km_updated_at: z.string(),
    plate: z.string().nullable(),
  }),
  odometer_readings: z.number(),
  /** Correções de km feitas pelo dono, da mais antiga para a mais nova. */
  km_corrections: z.array(z.object({ corrected_at: z.string(), from_km: z.number().nullable(), to_km: z.number() })).default([]),
  records: z.array(record),
});
const closedReport = z.object({ status: z.enum(["not_found", "revoked", "expired"]), expires_at: z.string().optional() });

export type SharedReport = z.infer<typeof okReport>;
export type SharedReportResult = SharedReport | z.infer<typeof closedReport>;

/** Valida o JSON devolvido por `shared_vehicle_report`. Formato inesperado vira "not_found". */
export function parseSharedReport(data: unknown): SharedReportResult {
  const ok = okReport.safeParse(data);
  if (ok.success) return ok.data;
  const closed = closedReport.safeParse(data);
  return closed.success ? closed.data : { status: "not_found" };
}

export interface HistoryInsights {
  services: number;
  /** Serviços feitos por oficina (cadastrada ou informada). */
  byWorkshop: number;
  /** Serviços lançados pela própria oficina no EasyCARe, a partir de uma ordem de serviço. */
  viaPlatform: number;
  firstDate: string | null;
  lastDate: string | null;
  /** Km sempre crescente ao longo das datas. Falso indica registro fora de ordem. */
  kmConsistent: boolean;
  /** Registros cuja km é menor que a de um serviço anterior. */
  kmIssues: number;
  totalCents: number | null;
}

/** Resumo do histórico para quem vai comprar: volume, origem e coerência da quilometragem. */
export function historyInsights(records: SharedRecord[], includeCosts: boolean): HistoryInsights {
  const sorted = [...records].sort((a, b) => a.performed_at.localeCompare(b.performed_at) || a.km - b.km);
  let maxKm = -1;
  let kmIssues = 0;
  for (const r of sorted) {
    if (r.km < maxKm) kmIssues++;
    maxKm = Math.max(maxKm, r.km);
  }
  return {
    services: sorted.length,
    byWorkshop: sorted.filter((r) => r.performer_type === "workshop").length,
    viaPlatform: sorted.filter((r) => r.via_workshop_order).length,
    firstDate: sorted[0]?.performed_at ?? null,
    lastDate: sorted.at(-1)?.performed_at ?? null,
    kmConsistent: kmIssues === 0,
    kmIssues,
    totalCents: includeCosts ? sorted.reduce((a, r) => a + (r.total_cost_cents ?? 0), 0) : null,
  };
}

export type ShareLinkState = "active" | "expired" | "revoked";
export function shareLinkState(l: { revoked_at: string | null; expires_at: string }, now = new Date()): ShareLinkState {
  if (l.revoked_at) return "revoked";
  return new Date(l.expires_at) <= now ? "expired" : "active";
}
