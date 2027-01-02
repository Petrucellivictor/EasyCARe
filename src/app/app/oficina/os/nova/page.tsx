import type { Metadata } from "next";
import { requireWorkshop } from "@/lib/workshop";
import { Card, EmptyState, Notice, PageHeader } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { formatPlate, vehicleLabel } from "@/lib/format";
import { mustData } from "@/lib/db-result";
import { loadRequested } from "@/lib/workshop-requested-server";
import { openServiceOrder } from "../../actions";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Nova ordem de serviço" };

interface GrantRow { vehicle_id: string; expires_at: string | null; vehicles: { id: string; make_name: string; model_name: string; model_year: number | null; plate: string | null; current_km: number } | null }

export default async function NewOrderPage({ searchParams }: { searchParams: Promise<{ agendamento?: string }> }) {
  const { agendamento } = single(await searchParams);
  const w = await requireWorkshop();
  const now = new Date().toISOString();
  const [grantRes, apptRes] = await Promise.all([
    w.supabase.from("vehicle_access_grants").select("vehicle_id, expires_at, vehicles(id, make_name, model_name, model_year, plate, current_km)")
      .eq("workshop_id", w.workshop.id).is("revoked_at", null).or(`expires_at.is.null,expires_at.gt.${now}`),
    agendamento && /^[0-9a-f-]{36}$/i.test(agendamento)
      ? w.supabase.from("appointments").select("id, vehicle_id, description, status").eq("id", agendamento).eq("workshop_id", w.workshop.id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  const seen = new Set<string>();
  const vehicles = (mustData(grantRes, "veículos autorizados") as unknown as GrantRow[]).filter((g) => g.vehicles && !seen.has(g.vehicle_id) && seen.add(g.vehicle_id)).map((g) => g.vehicles!);
  const ap = mustData(apptRes, "agendamento") as { id: string; vehicle_id: string; description: string | null; status: string } | null;
  const preset = ap?.status === "confirmed" ? ap : null;
  const requested = await loadRequested(w.supabase, w.workshop.id, preset?.id ?? null);

  return (
    <>
      <PageHeader eyebrow={w.workshop.name} title="Abrir ordem de serviço" description="Registre a entrada do veículo. Os itens do orçamento são adicionados em seguida." />
      {w.workshop.status !== "approved" ? <Notice tone="warn">Sua oficina precisa estar aprovada para abrir ordens de serviço.</Notice>
        : vehicles.length === 0 ? <EmptyState title="Nenhum veículo autorizado"
            description="O proprietário autoriza o acesso da sua oficina ao veículo quando agenda pelo EasyCARe. Peça ao cliente para fazer o agendamento pelo app." /> : (
        <Card className="max-w-2xl p-5 sm:p-6">
          <ActionForm action={openServiceOrder} submitLabel="Abrir OS" pendingText="Abrindo…">
            {preset && <input type="hidden" name="appointment_id" value={preset.id} />}
            <Field label="Veículo" htmlFor="vehicle_id" required>
              <Select id="vehicle_id" name="vehicle_id" defaultValue={preset?.vehicle_id ?? ""} required>
                <option value="" disabled>Selecione</option>
                {vehicles.map((v) => <option key={v.id} value={v.id}>{vehicleLabel(v)} · {formatPlate(v.plate)} · {v.current_km.toLocaleString("pt-BR")} km</option>)}
              </Select>
            </Field>
            <Field label="Quilometragem de entrada" htmlFor="entry_km" hint="Conforme o painel do veículo."><Input id="entry_km" name="entry_km" inputMode="numeric" className="num" /></Field>
            {requested.length > 0 && (
              <div className="rounded-xl p-4 text-[15px] ring-1 ring-slate-200">
                <h2 className="text-[17px] font-bold">Pedido no agendamento</h2>
                <ul className="mt-1 list-disc pl-5">{requested.map((o) => <li key={o.key}>{o.label}</li>)}</ul>
                <p className="mt-1 text-slate-600">Os pedidos acompanham a OS e aparecem ao montar o orçamento.</p>
              </div>
            )}
            <Field label="Serviços solicitados / relato do cliente" htmlFor="requested"><Textarea id="requested" name="requested" defaultValue={preset?.description ?? ""} /></Field>
          </ActionForm>
        </Card>
      )}
    </>
  );
}
