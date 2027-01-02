import type { Metadata } from "next";
import Link from "next/link";
import { requireWorkshop } from "@/lib/workshop";
import { Card, EmptyState, LinkButton, Notice, PageHeader } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Textarea } from "@/components/ui/form";
import { vehicleLabel } from "@/lib/format";
import { mustData } from "@/lib/db-result";
import { loadRequested } from "@/lib/workshop-requested-server";
import { openServiceOrder } from "../../actions";
import { single } from "@/lib/search-params";

import { OrderVehicleFields } from "@/components/workshop/OrderVehicleFields";
import { formatUsage, vehicleIdText } from "@/lib/usage";
import type { VehicleType } from "@/lib/types";

export const metadata: Metadata = { title: "Nova ordem de serviço" };

const RECENT = 200;
interface GrantRow { vehicle_id: string; expires_at: string | null; vehicles: { id: string; make_name: string; model_name: string; model_year: number | null; plate: string | null; hull_registration: string | null; vehicle_type: VehicleType; current_km: number } | null }

export default async function NewOrderPage({ searchParams }: { searchParams: Promise<{ agendamento?: string; veiculo?: string }> }) {
  const { agendamento, veiculo } = single(await searchParams);
  const w = await requireWorkshop();
  const now = new Date().toISOString();
  const grants = () => w.supabase.from("vehicle_access_grants").select("vehicle_id, expires_at, vehicles!inner(id, make_name, model_name, model_year, plate, hull_registration, vehicle_type, current_km)")
    .eq("workshop_id", w.workshop.id).is("revoked_at", null).is("vehicles.archived_at", null).or(`expires_at.is.null,expires_at.gt.${now}`);
  const [grantRes, apptRes] = await Promise.all([
    grants().order("created_at", { ascending: false }).limit(RECENT),
    agendamento && /^[0-9a-f-]{36}$/i.test(agendamento)
      ? w.supabase.from("appointments").select("id, vehicle_id, description, status").eq("id", agendamento).eq("workshop_id", w.workshop.id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  const ap = mustData(apptRes, "agendamento") as { id: string; vehicle_id: string; description: string | null; status: string } | null;
  const preset = ap?.status === "confirmed" ? ap : null;
  // O veículo pedido entra na lista mesmo que não esteja entre os mais recentes.
  const wanted = preset?.vehicle_id ?? (veiculo && /^[0-9a-f-]{36}$/i.test(veiculo) ? veiculo : null);
  const asked = wanted ? mustData(await grants().eq("vehicle_id", wanted).limit(1), "veículo") as unknown as GrantRow[] : [];
  const recent = mustData(grantRes, "veículos autorizados") as unknown as GrantRow[];
  const seen = new Set<string>();
  const vehicles = [...asked, ...recent].filter((g) => g.vehicles && !seen.has(g.vehicle_id) && seen.add(g.vehicle_id)).map((g) => g.vehicles!);
  const requested = await loadRequested(w.supabase, w.workshop.id, preset?.id ?? null);

  return (
    <>
      <PageHeader eyebrow={w.workshop.name} title="Abrir ordem de serviço" description="Registre a entrada do veículo. Os itens do orçamento são adicionados em seguida." />
      {w.workshop.status !== "approved" ? <Notice tone="warn">Sua oficina precisa estar aprovada para abrir ordens de serviço.</Notice>
        : vehicles.length === 0 ? <EmptyState title="Nenhum veículo para atender"
            description="Cadastre o cliente e o veículo que chegaram na oficina. Quem usa o app aparece aqui depois de agendar."
            action={<LinkButton href="/app/oficina/clientes/novo">Cadastrar cliente</LinkButton>} /> : (
        <Card className="max-w-2xl p-5 sm:p-6">
          <ActionForm action={openServiceOrder} submitLabel="Abrir OS" pendingText="Abrindo…">
            {preset && <input type="hidden" name="appointment_id" value={preset.id} />}
            <OrderVehicleFields preset={wanted && seen.has(wanted) ? wanted : ""} vehicles={vehicles.map((v) => ({ id: v.id, type: v.vehicle_type, label: `${vehicleLabel(v)}, ${vehicleIdText(v)}, ${formatUsage(v.current_km, v.vehicle_type)}` }))} />
            <p className="text-[15px] text-slate-600">{recent.length === RECENT && <>A lista mostra os <span className="num">{RECENT}</span> veículos mais recentes. </>}Não está na lista? <Link href="/app/oficina/clientes/novo" className="link">Cadastre o cliente</Link> ou <Link href="/app/oficina/clientes" className="link">procure em Clientes</Link>.</p>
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
