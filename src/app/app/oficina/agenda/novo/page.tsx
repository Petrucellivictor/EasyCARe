import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireWorkshop } from "@/lib/workshop";
import { Card, EmptyState, LinkButton, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
import { Input } from "@/components/ui/form";
import { WalkInBookingForm } from "@/components/workshop/WalkInBookingForm";
import { TwinShot } from "@/components/twin/TwinShot";
import { Plate } from "@/components/vehicle/Plate";
import { mustData } from "@/lib/db-result";
import { todayIso, vehicleLabel } from "@/lib/format";
import { single } from "@/lib/search-params";
import type { FuelType, VehicleType } from "@/lib/types";
import { hasOpeningHours } from "@/lib/workshop-hours";

export const metadata: Metadata = { title: "Marcar horário" };

interface V { id: string; org_id: string; make_name: string; model_name: string; model_year: number | null; plate: string | null; hull_registration: string | null; vehicle_type: VehicleType; fuel: FuelType | null }
const VEHICLE = "id, org_id, make_name, model_name, model_year, plate, hull_registration, vehicle_type, fuel";
const LIMIT = 20;

export default async function NewBookingPage({ searchParams }: { searchParams: Promise<{ veiculo?: string; q?: string }> }) {
  const { veiculo, q } = single(await searchParams);
  const w = await requireWorkshop();
  const customers = () => w.supabase.from("workshop_customers").select("id, name, phone, org_id").eq("workshop_id", w.workshop.id).not("org_id", "is", null).is("erased_at", null);
  const head = <PageHeader eyebrow={w.workshop.name} title="Marcar horário" description="Para quem ligou ou passou na oficina. O horário já nasce confirmado e ocupa a vaga na agenda." />;
  if (w.workshop.status !== "approved") return <>{head}<Notice tone="warn">Sua oficina precisa estar aprovada para marcar horários.</Notice></>;

  if (veiculo) {
    if (!/^[0-9a-f-]{36}$/i.test(veiculo)) notFound();
    const v = mustData(await w.supabase.from("vehicles").select(VEHICLE).eq("id", veiculo).is("archived_at", null).maybeSingle(), "veículo") as V | null;
    const c = v && mustData(await customers().eq("org_id", v.org_id).maybeSingle(), "cliente") as { id: string; name: string; phone: string | null } | null;
    if (!v || !c) notFound();
    const services = mustData(await w.supabase.from("workshop_services").select("id, name, duration_minutes").eq("workshop_id", w.workshop.id).eq("is_active", true).order("name"), "serviços") as { id: string; name: string; duration_minutes: number | null }[];
    return (
      <>
        {head}
        <Card className="max-w-2xl p-5 sm:p-6">
          <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-200 pb-4">
            <TwinShot type={v.vehicle_type} electric={v.fuel === "electric"} solid className="h-32 w-full sm:h-24 sm:w-44" />
            <Plate plate={v.plate} hull={v.hull_registration} type={v.vehicle_type} size="sm" />
            <p className="min-w-0 flex-1 basis-44 text-[15px]"><b className="block text-lg leading-tight font-semibold">{c.name}</b>{vehicleLabel(v)}</p>
            <Link href="/app/oficina/agenda/novo" className="link inline-flex min-h-11 items-center text-[15px]">Trocar</Link>
          </div>
          <WalkInBookingForm workshopId={w.workshop.id} vehicleId={v.id} slots={hasOpeningHours(w.workshop.opening_hours)} today={todayIso()} services={services} />
        </Card>
      </>
    );
  }

  const term = (q ?? "").trim().replace(/[,%()\\"]/g, "");
  const plate = term.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  // Nome e telefone no cadastro, ou placa: o veículo encontrado só vale se a conta for de um cliente desta oficina.
  const byPlate = plate.length >= 3 ? mustData(await w.supabase.from("vehicles").select("org_id").ilike("plate", `%${plate}%`).is("archived_at", null).limit(LIMIT), "veículos") as { org_id: string }[] : [];
  const match = [`name.ilike.%${term}%`, `phone.ilike.%${term}%`, ...(byPlate.length ? [`org_id.in.(${byPlate.map((v) => v.org_id).join(",")})`] : [])].join(",");
  const found = mustData(await (term ? customers().or(match) : customers()).order("created_at", { ascending: false }).limit(LIMIT), "clientes") as { id: string; name: string; phone: string | null; org_id: string }[];
  const vehicles = found.length ? mustData(await w.supabase.from("vehicles").select(VEHICLE).in("org_id", found.map((c) => c.org_id)).is("archived_at", null).order("created_at"), "veículos") as V[] : [];
  return (
    <>
      {head}
      <form className="mb-5 flex max-w-xl gap-2" role="search">
        <label htmlFor="q" className="sr-only">Buscar cliente</label>
        <Input id="q" name="q" defaultValue={q ?? ""} placeholder="Nome, telefone ou placa" />
        <button className={buttonClass("secondary", "min-h-12!")}>Buscar</button>
      </form>
      <p className="mb-4 text-[15px] text-slate-600">Cliente novo? <Link href="/app/oficina/clientes/novo?depois=agenda" className="link">Cadastre e marque em seguida</Link>. Quem usa o app agenda pela própria conta.</p>
      {found.length === 0 ? <EmptyState title={term ? "Nenhum cliente encontrado" : "Nenhum cliente cadastrado"} description={term ? "Confira a escrita ou cadastre o cliente." : "Cadastre quem ligou para marcar o primeiro horário."} action={<LinkButton href="/app/oficina/clientes/novo?depois=agenda">Cadastrar cliente</LinkButton>} /> : (
        <Card className="max-w-3xl overflow-hidden">
          <ul className="divide-y divide-slate-200" aria-label={term ? "Clientes encontrados" : "Clientes recentes"}>
            {found.map((c) => {
              const own = vehicles.filter((v) => v.org_id === c.org_id);
              return (
                <li key={c.id} className="px-4 py-3 sm:px-6">
                  <p className="text-lg font-semibold">{c.name}{c.phone && <span className="num ml-2 text-[15px] font-normal text-slate-600">{c.phone}</span>}</p>
                  {own.length === 0 && <Link href={`/app/oficina/clientes/novo?cliente=${c.id}&depois=agenda`} className="link inline-flex min-h-11 items-center text-[15px]">Adicionar veículo</Link>}
                  {own.map((v) => <Link key={v.id} href={`/app/oficina/agenda/novo?veiculo=${v.id}`} className="-mx-2 flex min-h-12 flex-wrap items-center gap-3 rounded-[10px] px-2 py-1.5 text-[15px] hover:bg-slate-50"><TwinShot type={v.vehicle_type} electric={v.fuel === "electric"} solid className="h-12 w-20 shrink-0" /><Plate plate={v.plate} hull={v.hull_registration} type={v.vehicle_type} size="sm" /><span className="font-medium">{vehicleLabel(v)}</span></Link>)}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      {found.length === LIMIT && <p className="mt-3 text-[15px] text-slate-600">Mostrando <span className="num">{LIMIT}</span> clientes. Busque por nome, telefone ou placa para achar outro.</p>}
    </>
  );
}
