import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Users } from "lucide-react";
import { canManage, getContext } from "@/lib/auth";
import { Card, EmptyState, LinkButton, Notice, PageHeader, buttonClass } from "@/components/ui/primitives";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input, Select } from "@/components/ui/form";
import { ConfirmForm } from "@/components/ui/ConfirmForm";
import { LicenseBadge } from "@/components/fleet/LicenseBadge";
import { UpgradePanel } from "@/components/fleet/Upgrade";
import { isCurrentPeriod } from "@/lib/fleet/drivers";
import { hasFeature } from "@/lib/fleet/features";
import { LICENSE_CATEGORIES } from "@/lib/fleet/license";
import { formatDate, todayIso } from "@/lib/format";
import { vehicleName, vehicleNames } from "@/lib/vehicle-name";
import { VehicleName } from "@/components/vehicle/VehicleName";
import { ROLE_LABEL } from "@/lib/labels";
import type { OrgRole } from "@/lib/types";
import { assignDriver, endDriver, saveLicense, setOnlyAssigned } from "../actions";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Motoristas" };
interface Member { user_id: string; full_name: string | null; email: string | null; role: OrgRole }
interface Period { id: string; vehicle_id: string; user_id: string; is_primary: boolean; starts_on: string; ends_on: string | null; vehicles: { make_name: string; model_name: string; model_year: number | null; plate: string | null } | null }
interface License { user_id: string; category: string; expires_on: string }
interface VehicleOption { id: string; make_name: string; model_name: string; model_year: number | null; plate: string | null }


export default async function DriversPage({ searchParams }: { searchParams: Promise<{ veiculo?: string }> }) {
  const { veiculo } = single(await searchParams);
  const ctx = await getContext();
  if (!canManage(ctx.role)) redirect("/app/frota");
  const enabled = hasFeature(ctx.plan, "drivers");
  const today = todayIso();
  const cols = "id, vehicle_id, user_id, is_primary, starts_on, ends_on, vehicles(make_name, model_name, model_year, plate, hull_registration, vehicle_type)";
  const [members, vehiclesRes, openRes, licensesRes, settingsRes] = await Promise.all([
    ctx.supabase.rpc("org_member_directory", { p_org: ctx.org.id }),
    ctx.supabase.from("vehicles").select("id, make_name, model_name, model_year, plate, hull_registration, vehicle_type").eq("org_id", ctx.org.id).is("archived_at", null).order("make_name").order("model_name").limit(1000),
    ctx.supabase.from("vehicle_drivers").select(cols).eq("org_id", ctx.org.id).or(`ends_on.is.null,ends_on.gt.${today}`).order("starts_on", { ascending: false }).limit(1000),
    ctx.supabase.from("driver_licenses").select("user_id, category, expires_on").eq("org_id", ctx.org.id),
    ctx.supabase.from("org_fleet_settings").select("drivers_only_assigned").eq("org_id", ctx.org.id).maybeSingle(),
  ]);
  const vehicles = (vehiclesRes.data ?? []) as VehicleOption[];
  const names = vehicleNames(vehicles);
  const selected = vehicles.find((v) => v.id === veiculo)?.id;
  let hq = ctx.supabase.from("vehicle_drivers").select(cols).eq("org_id", ctx.org.id).not("ends_on", "is", null).lte("ends_on", today).order("ends_on", { ascending: false }).limit(50);
  if (selected) hq = hq.eq("vehicle_id", selected);
  const historyRes = await hq;

  const people = ((members.data ?? []) as Member[]).filter((m) => m.role !== "viewer");
  const open = (openRes.data ?? []) as unknown as Period[];
  const history = (historyRes.data ?? []) as unknown as Period[];
  const licenses = new Map(((licensesRes.data ?? []) as License[]).map((l) => [l.user_id, l]));
  const onlyAssigned = (settingsRes.data as { drivers_only_assigned: boolean } | null)?.drivers_only_assigned === true;
  const name = (id: string) => people.find((m) => m.user_id === id)?.full_name ?? "Pessoa que saiu da conta";
  const failed = members.error || openRes.error || vehiclesRes.error;

  const periods = (list: Period[]) => (
    <ul className="divide-y divide-slate-200">
      {list.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-1.5">
          <span className="min-w-0 py-1 text-[15px]"><Link href={`/app/veiculos/${p.vehicle_id}`} className="font-semibold hover:underline">{p.vehicles ? <VehicleName name={names.get(p.vehicle_id) ?? vehicleName(p.vehicles)} /> : "Veículo"}</Link>
            <span className="block text-sm text-slate-600">{p.is_primary ? "Principal" : "Também dirige"} · {isCurrentPeriod(p, today) ? "desde" : "a partir de"} {formatDate(p.starts_on)}{p.ends_on ? `, até ${formatDate(p.ends_on)}` : ""}</span></span>
          <ConfirmForm action={endDriver} fields={{ id: p.id }} label="Encerrar" variant="secondary" question="Encerrar hoje? O período fica no histórico." confirm="Encerrar" />
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <PageHeader eyebrow={ctx.org.name} title="Motoristas" description="Quem está com cada veículo, desde quando, e a validade da CNH de cada pessoa."
        actions={enabled && vehicles.length > 0 ? <a href="#colocar" className={buttonClass("primary", "lg:hidden")}>Colocar motorista</a> : undefined} />
      {failed && <div className="mb-6"><Notice tone="error">Não foi possível carregar todos os dados. Recarregue a página.</Notice></div>}
      {!enabled && (
        <div className="space-y-6">
          <UpgradePanel feature="drivers" planName={ctx.plan?.name} role={ctx.role} />
          {open.length > 0 && <Card className="p-5 sm:p-6"><h2 className="text-[22px] font-bold">Períodos em aberto</h2><p className="mt-1 text-sm text-slate-600">O histórico continua guardado. Você ainda pode encerrar os períodos abertos.</p>{periods(open)}</Card>}
        </div>
      )}
      {enabled && (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 space-y-6">
            <section aria-label="Pessoas" className="card divide-y divide-slate-200">
              {people.map((m) => {
                const l = licenses.get(m.user_id);
                const mine = open.filter((p) => p.user_id === m.user_id);
                return (
                  <div key={m.user_id} className="px-5 pt-4 pb-2 sm:px-6">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <div className="min-w-32 flex-1"><h2 className="truncate text-lg leading-tight font-semibold">{m.full_name ?? "Sem nome"}</h2><div className="text-[15px] text-slate-600">{ROLE_LABEL[m.role]}{l ? ` · CNH ${l.category}` : ""}</div></div>
                      {l ? <LicenseBadge expiresOn={l.expires_on} today={today} /> : <span className="text-sm text-slate-600">CNH não informada</span>}
                    </div>
                    {mine.length > 0 ? <div className="mt-2 border-t border-slate-200">{periods(mine)}</div> : <p className="mt-2 text-[15px] text-slate-600">Sem veículo no momento.</p>}
                    <details>
                      <summary className="inline-flex min-h-11 cursor-pointer items-center text-[15px] link">{l ? "Atualizar CNH" : "Informar CNH"}</summary>
                      <ActionForm action={saveLicense} submitLabel="Salvar CNH" variant="secondary" className="mt-2 mb-4">
                        <input type="hidden" name="user" value={m.user_id} />
                        <div className="grid gap-4 sm:grid-cols-2">
                          <Field label="Categoria" htmlFor={`cat-${m.user_id}`}><Select id={`cat-${m.user_id}`} name="category" defaultValue={l?.category ?? ""} required><option value="" disabled>Escolha</option>{LICENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
                          <Field label="Validade" htmlFor={`exp-${m.user_id}`}><Input id={`exp-${m.user_id}`} name="expires_on" type="date" defaultValue={l?.expires_on} required /></Field>
                        </div>
                        <p className="text-[13px] text-slate-600">Não pedimos o número do documento. Avisamos os gestores e a própria pessoa 30 e 7 dias antes, e no dia do vencimento.</p>
                      </ActionForm>
                    </details>
                  </div>
                );
              })}
              {people.length <= 1 && <div className="flex flex-wrap items-center gap-4 p-5 sm:px-6"><Users className="size-6 text-brand-700" aria-hidden /><p className="min-w-52 flex-1 text-[15px] text-slate-600">Convide a equipe com o papel Motorista para colocar cada pessoa no veículo certo.</p><LinkButton href="/app/conta" variant="secondary">Convidar pessoas</LinkButton></div>}
            </section>

            <Card className="p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-[22px] font-bold">Histórico</h2>
                <form className="flex w-full gap-2 sm:w-auto"><Select name="veiculo" defaultValue={selected ?? ""} aria-label="Veículo" className="sm:w-60"><option value="">Todos os veículos</option>{vehicles.map((v) => <option key={v.id} value={v.id}>{names.get(v.id)}</option>)}</Select><button className={buttonClass("secondary", "min-h-12")}>Ver</button></form>
              </div>
              {history.length === 0 ? <p className="mt-4 text-sm text-slate-600">Nenhum período encerrado{selected ? " para este veículo" : ""}.</p> : (
                <ol className="mt-3 divide-y divide-slate-200">
                  {history.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-3 text-[15px]">
                      <span className="min-w-0"><b className="font-semibold">{name(p.user_id)}</b>{p.is_primary ? "" : " (também dirigia)"}<span className="block text-slate-600">{p.vehicles ? <VehicleName name={names.get(p.vehicle_id) ?? vehicleName(p.vehicles)} /> : "Veículo"}</span></span>
                      <span className="num text-sm text-slate-600">{formatDate(p.starts_on)} a {formatDate(p.ends_on)}</span>
                    </li>
                  ))}
                </ol>
              )}
              {history.length === 50 && <p className="mt-2 text-[13px] text-slate-600">Mostrando os 50 períodos mais recentes. Escolha um veículo para ver os dele.</p>}
            </Card>
          </div>

          <aside className="space-y-5">
            <Card className="scroll-mt-20 p-5" id="colocar">
              <h2 className="mb-4 text-[19px] font-bold">Colocar motorista</h2>
              {vehicles.length === 0 ? <EmptyState title="Nenhum veículo ativo" /> : (
                <ActionForm action={assignDriver} submitLabel="Salvar motorista" submitClassName="w-full">
                  <Field label="Veículo" htmlFor="d-vehicle"><Select id="d-vehicle" name="vehicle" defaultValue={selected ?? ""} required><option value="" disabled>Escolha</option>{vehicles.map((v) => <option key={v.id} value={v.id}>{names.get(v.id)}</option>)}</Select></Field>
                  <Field label="Pessoa" htmlFor="d-user"><Select id="d-user" name="user" defaultValue="" required><option value="" disabled>Escolha</option>{people.map((m) => <option key={m.user_id} value={m.user_id}>{m.full_name ?? m.email}</option>)}</Select></Field>
                  <Field label="A partir de" htmlFor="d-start"><Input id="d-start" type="date" name="starts_on" defaultValue={today} required /></Field>
                  <Field label="Como" htmlFor="d-kind" hint="Cada veículo tem um motorista principal por vez."><Select id="d-kind" name="kind" defaultValue="main"><option value="main">Motorista principal</option><option value="extra">Também dirige</option></Select></Field>
                  <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" name="replace" defaultChecked className="size-5 shrink-0 accent-brand-500" /> Encerrar o motorista principal atual nesta data</label>
                </ActionForm>
              )}
            </Card>
            <Card className="p-5">
              <h2 className="text-[19px] font-bold">Registrar só nos próprios veículos</h2>
              <p className="mt-1.5 mb-4 text-sm text-slate-600">{onlyAssigned
                ? "Ligado. Quem tem o papel Motorista lança km, serviços, abastecimentos e checklists e responde à oficina só nos veículos que estão com ele. Os outros ficam só para consulta: ele ainda vê histórico, gastos e documentos."
                : "Desligado. Quem tem o papel Motorista pode registrar em qualquer veículo da conta. Com a regra ligada, ele registra só nos que estão com ele e continua consultando os outros."}</p>
              <ActionForm action={setOnlyAssigned} submitLabel={onlyAssigned ? "Desligar regra" : "Ligar regra"} variant="secondary"><input type="hidden" name="on" value={onlyAssigned ? "0" : "1"} /></ActionForm>
            </Card>
          </aside>
        </div>
      )}
    </>
  );
}
