import type { Metadata } from "next";
import { requireWorkshop } from "@/lib/workshop";
import { Card, EmptyState, Notice, PageHeader } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { formatPlate, vehicleLabel } from "@/lib/format";
import { openServiceOrder } from "../../actions";

export const metadata: Metadata = { title: "Nova ordem de serviço" };

interface GrantRow { vehicle_id: string; expires_at: string | null; vehicles: { id: string; make_name: string; model_name: string; model_year: number | null; plate: string | null; current_km: number } | null }

export default async function NewOrderPage({ searchParams }: { searchParams: Promise<{ agendamento?: string }> }) {
  const { agendamento } = await searchParams;
  const w = await requireWorkshop();
  const now = new Date().toISOString();
  const [{ data: grants }, { data: appt }] = await Promise.all([
    w.supabase.from("vehicle_access_grants").select("vehicle_id, expires_at, vehicles(id, make_name, model_name, model_year, plate, current_km)")
      .eq("workshop_id", w.workshop.id).is("revoked_at", null).or(`expires_at.is.null,expires_at.gt.${now}`),
    agendamento && /^[0-9a-f-]{36}$/i.test(agendamento)
      ? w.supabase.from("appointments").select("id, vehicle_id, description, status").eq("id", agendamento).eq("workshop_id", w.workshop.id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const seen = new Set<string>();
  const vehicles = ((grants ?? []) as unknown as GrantRow[]).filter((g) => g.vehicles && !seen.has(g.vehicle_id) && seen.add(g.vehicle_id)).map((g) => g.vehicles!);
  const ap = appt as { id: string; vehicle_id: string; description: string | null; status: string } | null;
  const preset = ap?.status === "confirmed" ? ap : null;

  return (
    <>
      <PageHeader eyebrow={w.workshop.name} title="Abrir ordem de serviço" description="Registre a entrada do veículo. Os itens do orçamento são adicionados em seguida." />
      {w.workshop.status !== "approved" ? <Notice tone="warn">Sua oficina precisa estar aprovada para abrir ordens de serviço.</Notice>
        : vehicles.length === 0 ? <EmptyState title="Nenhum veículo autorizado"
            description="O proprietário autoriza o acesso da sua oficina ao veículo quando agenda pelo EasyCARe. Peça ao cliente para fazer o agendamento pelo app." /> : (
        <Card className="max-w-2xl p-5">
          <ActionForm action={openServiceOrder} submitLabel="Abrir OS" pendingText="Abrindo…">
            {preset && <input type="hidden" name="appointment_id" value={preset.id} />}
            <Field label="Veículo" htmlFor="vehicle_id" required>
              <Select id="vehicle_id" name="vehicle_id" defaultValue={preset?.vehicle_id ?? ""} required>
                <option value="" disabled>Selecione</option>
                {vehicles.map((v) => <option key={v.id} value={v.id}>{vehicleLabel(v)} · {formatPlate(v.plate)} · {v.current_km.toLocaleString("pt-BR")} km</option>)}
              </Select>
            </Field>
            <Field label="Quilometragem de entrada" htmlFor="entry_km" hint="Conforme o painel do veículo."><Input id="entry_km" name="entry_km" inputMode="numeric" className="num" /></Field>
            <Field label="Serviços solicitados / relato do cliente" htmlFor="requested"><Textarea id="requested" name="requested" defaultValue={preset?.description ?? ""} /></Field>
          </ActionForm>
        </Card>
      )}
    </>
  );
}
