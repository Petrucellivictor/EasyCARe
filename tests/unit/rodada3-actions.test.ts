import { beforeEach, describe, expect, it, vi } from "vitest";

const V = "11111111-1111-4111-8111-111111111111";
const m = vi.hoisted(() => ({
  writes: [] as { table: string; op: string; row: unknown }[],
  rpcs: [] as { fn: string; args: Record<string, unknown> }[],
  rows: {} as Record<string, unknown>,
  rpc: {} as Record<string, unknown>,
  writeError: null as { message: string } | null,
  notified: [] as string[],
}));

/** Consulta encadeável: leituras devolvem m.rows[tabela]; gravações ficam em m.writes. */
function chain(table: string) {
  let wrote = false;
  const result = () => ({ data: m.rows[table] ?? null, error: wrote ? m.writeError : null });
  const q: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve(result()).then(ok) };
  for (const f of ["select", "eq", "is", "in", "order", "limit"]) q[f] = () => q;
  for (const f of ["single", "maybeSingle"]) q[f] = async () => result();
  for (const op of ["insert", "update", "upsert"]) q[op] = (row: unknown) => { wrote = true; m.writes.push({ table, op, row }); return q; };
  return q;
}
const supabase = vi.hoisted(() => ({ from: (t: string): unknown => t, rpc: (): unknown => null }));
supabase.from = chain;
supabase.rpc = ((fn: string, args: Record<string, unknown>) => {
  m.rpcs.push({ fn, args });
  const r = Promise.resolve(m.rpc[fn] instanceof Error ? { data: null, error: { message: (m.rpc[fn] as Error).message } } : { data: m.rpc[fn] ?? null, error: null });
  return Object.assign(r, { maybeSingle: () => r });
}) as typeof supabase.rpc;

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); }, notFound: vi.fn() }));
vi.mock("@/lib/auth", () => {
  const ctx = async () => ({ supabase, user: { id: "u" }, org: { id: "o" }, role: "owner" });
  return { getContext: ctx, requireStaff: ctx, canManage: () => true, canLog: () => true };
});
vi.mock("@/lib/workshop", () => ({
  ACTIVE_WS_COOKIE: "w", canManageWorkshop: () => true, getWorkshopMemberships: vi.fn(),
  requireWorkshop: async () => ({ supabase, user: { id: "u" }, wsRole: "owner", workshop: { id: "ws", name: "Oficina", opening_hours: { mon: [["08:00", "18:00"]] } } }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => supabase }));
vi.mock("@/lib/vehicles", () => ({ BUCKET: "b", safeRecompute: async () => true, storagePath: vi.fn(), uploadToStorage: vi.fn(),
  getVehicleOr404: async () => ({ id: "v", org_id: "o", current_km: 50_000, vehicle_type: "car", archived_at: null }) }));
vi.mock("@/app/(auth)/actions", () => ({ signOut: vi.fn() }));
vi.mock("@/lib/uploads", () => ({ receiveUploads: async () => ({ keep: async () => {} }) }));
vi.mock("@/lib/notifications/inapp", () => ({ notifyUsers: async (_: string[], n: { body: string }) => { m.notified.push(n.body); }, orgDecisionMakers: async () => [], workshopStaff: async () => [] }));

import * as oficina from "@/app/app/oficina/actions";
import * as veiculos from "@/app/app/veiculos/actions";
import { createFuelLog, voidFuelLog } from "@/app/app/veiculos/abastecimento-actions";
import { createChecklist } from "@/app/app/veiculos/checklist-actions";
import { createListing } from "@/app/app/classificados/actions";
import { updateMyAppointment } from "@/app/app/agendamentos/actions";
import { saveNotificationPrefs } from "@/app/app/configuracoes/actions";
import { checklistFor } from "@/lib/checklist";

const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
beforeEach(() => {
  m.writes = []; m.rpcs = []; m.notified = []; m.writeError = null;
  m.rpc = { can_log_vehicle: true, can_manage_vehicle: true };
  m.rows = { service_orders: { id: V, number: 1, status: "received", vehicle_id: "v", appointment_id: null, vehicles: { org_id: "o" } } };
});
const saved = () => m.writes.length + m.rpcs.filter((r) => !r.fn.startsWith("can_")).length;

const fuel = { filled_at: "2026-01-10", km: "50.100", fuel: "gasoline", quantity: "40", total: "240,00" };
const record = { title: "Óleo", performed_at: "2026-01-10", km: "50.100", performer_type: "self", labor_cost: "", parts_cost: "" };
const part = { part_name: "Filtro", part_brand: "", part_reference: "", part_quantity: "1", part_warranty: "" };
const answers = Object.fromEntries(checklistFor("car").map((d) => [`status_${d.key}`, "ok"]));
const listing = { vehicle_id: V, title: "Onix 2021", price: "65.900", condition: "good", city: "Campinas", state: "SP", contact_name: "Ana", contact_email: "a@b.com" };
type Act = (f: FormData) => Promise<{ error?: string; ok?: string; fieldErrors?: Record<string, string> } | undefined>;
const FIELDS: [string, Act, Record<string, string>, string, string?][] = [
  ["serviço da oficina: preço", (f) => oficina.saveService(undefined, f), { name: "Freios" }, "price_from"],
  ["serviço da oficina: duração", (f) => oficina.saveService(undefined, f), { name: "Freios" }, "duration_minutes"],
  ["OS: desconto", (f) => oficina.updateSoDetails(undefined, f), { id: V }, "discount"],
  ["OS: valor do item", (f) => oficina.addSoItem(undefined, f), { id: V, kind: "labor", description: "Freios" }, "unit_price"],
  ["OS: quantidade do item", (f) => oficina.addSoItem(undefined, f), { id: V, kind: "labor", description: "Freios", unit_price: "10" }, "quantity"],
  ["OS: km de entrada", (f) => oficina.openServiceOrder(undefined, f), { vehicle_id: V }, "entry_km"],
  ["OS: km de saída", (f) => oficina.deliverServiceOrder(undefined, f), { id: V }, "exit_km"],
  ["OS: km do checklist", (f) => oficina.saveChecklist(undefined, f), { id: V, kind: "check_in" }, "km"],
  ["garantia: limite de km", (f) => oficina.addWarranty(undefined, f), { id: V, part_name: "Filtro", installed_at: "2026-01-10", warranty_until: "2027-01-10" }, "km_limit"],
  ["manutenção: mão de obra", (f) => veiculos.recordMaintenance("v", undefined, f), record, "labor_cost"],
  ["manutenção: peças", (f) => veiculos.recordMaintenance("v", undefined, f), record, "parts_cost"],
  ["manutenção: quantidade da peça", (f) => veiculos.recordMaintenance("v", undefined, f), { ...record, ...part }, "part_quantity", "parts"],
  ["manutenção: garantia da peça", (f) => veiculos.recordMaintenance("v", undefined, f), { ...record, ...part }, "part_warranty", "parts"],
  ["leitura de km", (f) => veiculos.addOdometerReading("v", undefined, f), {}, "km"],
  ["leitura: média semanal", (f) => veiculos.addOdometerReading("v", undefined, f), { km: "50100" }, "weekly_km_avg"],
  ["abastecimento: valor", (f) => createFuelLog("v", undefined, f), fuel, "total"],
  ["abastecimento: quantidade", (f) => createFuelLog("v", undefined, f), fuel, "quantity"],
  ["abastecimento: km", (f) => createFuelLog("v", undefined, f), fuel, "km"],
  ["checklist pré-viagem: km", (f) => createChecklist("v", undefined, f), answers, "km"],
  ["anúncio: preço", (f) => createListing(undefined, f), listing, "price"],
];

describe("valor inválido não é gravado como zero", () => {
  for (const [name, act, base, field, key = field] of FIELDS) {
    it.each(["a combinar", "-100"])(`${name}: %s`, async (value) => {
      const r = await act(form({ ...base, [field]: value }));
      expect(r?.ok).toBeUndefined();
      expect(r?.fieldErrors?.[key]).toBeTruthy();
      expect(saved()).toBe(0);
    });
  }
  it("avisos: 10.000 km é dez mil, e decimal é erro", async () => {
    const prefs = (km_before: string) => saveNotificationPrefs(undefined, form({ days_before: "30, 7", km_before, overdue_repeat_days: "7" }));
    expect((await prefs("500, 10.5"))?.fieldErrors?.km_before).toBeTruthy();
    expect(saved()).toBe(0);
    expect((await prefs("10.000, 500"))?.ok).toBeTruthy();
    expect(m.writes[0].row).toMatchObject({ km_before: [10000, 500], days_before: [30, 7], overdue_repeat_days: 7 });
  });
  it("vazio continua valendo zero ou sem preço", async () => {
    expect((await oficina.saveService(undefined, form({ name: "Freios", price_from: "" })))?.ok).toBeTruthy();
    expect((await oficina.updateSoDetails(undefined, form({ id: V, discount: "" })))?.ok).toBeTruthy();
    expect(m.writes.map((w) => w.row)).toEqual([expect.objectContaining({ price_from_cents: null }), expect.objectContaining({ discount_cents: 0 })]);
  });
});

describe("km do registro anulado", () => {
  it("manutenção e abastecimento devolvem o sinal só quando a km veio dali", async () => {
    m.rows.fuel_logs = [{ id: "f" }];
    m.rpc.voided_km = { km: 500_000, previous_km: 50_000 };
    const reason = form({ reason: "digitei errado" });
    expect(await veiculos.voidRecord("v", "r", undefined, reason)).toMatchObject({ kmFromVoided: { km: 500_000, previousKm: 50_000 } });
    expect(await voidFuelLog("v", "f", undefined, reason)).toMatchObject({ kmFromVoided: { km: 500_000, previousKm: 50_000 } });
    m.rpc.voided_km = null;
    expect(await voidFuelLog("v", "f", undefined, reason)).not.toHaveProperty("kmFromVoided");
    m.rpc.voided_km = new Error("fora do ar");
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await voidFuelLog("v", "f", undefined, reason))?.ok).toMatch(/anulado.*conferir a quilometragem/i);
  });
  it("motorista é orientado a chamar o gestor", async () => {
    m.writeError = { message: "KM_DECREASE: menor" };
    m.rpc.can_manage_vehicle = false;
    expect((await veiculos.addOdometerReading("v", undefined, form({ km: "49000" })))?.error).toMatch(/gestor da conta/);
    expect((await createChecklist("v", undefined, form({ ...answers, km: "49000" })))?.error).toMatch(/gestor da conta/);
    m.rpc.can_manage_vehicle = true;
    expect((await veiculos.addOdometerReading("v", undefined, form({ km: "49000" })))?.error).toMatch(/Corrigir quilometragem/);
  });
});

describe("horário proposto", () => {
  const appt = { status: "reschedule_proposed", confirmed_start: "2030-01-07T12:00:00+00:00", duration_minutes: 60, requested_by: "c", org_id: "o", vehicle_id: "v" };
  it("propõe de novo com aviso fora do expediente e avisa o cliente", async () => {
    m.rows.appointments = appt;
    // 08/01/2030 é terça: a oficina só abre segunda
    const r = await oficina.respondAppointment(undefined, form({ id: V, action: "propose", proposed_start: "2030-01-08T10:00" }));
    expect(r?.ok).toMatch(/Atenção: a oficina não abre neste dia/);
    expect(m.writes[0].row).toMatchObject({ status: "reschedule_proposed", confirmed_start: "2030-01-08T13:00:00.000Z" });
    expect(m.notified[0]).toMatch(/mudou a proposta de/);
  });
  it("mesmo horário e cancelamento sem motivo são recusados", async () => {
    m.rows.appointments = appt;
    expect((await oficina.respondAppointment(undefined, form({ id: V, action: "propose", proposed_start: "2030-01-07T09:00" })))?.error).toMatch(/já é o horário/);
    expect((await oficina.respondAppointment(undefined, form({ id: V, action: "cancel", note: " " })))?.fieldErrors?.note).toBeTruthy();
    expect(saved()).toBe(0);
  });
  it("cliente não aceita um horário diferente do que viu", async () => {
    m.rows.appointments = null;
    await expect(updateMyAppointment(form({ id: V, action: "accept", seen_start: "2030-01-07T12:00:00+00:00" }))).rejects.toThrow("erro=horario");
    m.writes = [];
    await expect(updateMyAppointment(form({ id: V, action: "accept" }))).rejects.toThrow("erro=1");
  });
});
