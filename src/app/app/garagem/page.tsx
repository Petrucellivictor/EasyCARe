import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Warehouse } from "lucide-react";
import { getContext, canManage } from "@/lib/auth";
import { listVehiclesWithStatus } from "@/lib/queries";
import { currentDriverVehicleIds, logsOnlyAssigned, type FleetSettings } from "@/lib/fleet/drivers";
import { mustData } from "@/lib/db-result";
import { EmptyState, LinkButton, Notice, PageHeader } from "@/components/ui/primitives";
import { VehicleCard } from "@/components/vehicle/VehicleCard";
import { StatusLegend } from "@/components/maintenance/status";
import { plural } from "@/lib/format";
import { single } from "@/lib/search-params";

export const metadata: Metadata = { title: "Minha garagem" };

export default async function GaragePage({ searchParams }: { searchParams: Promise<{ arquivados?: string }> }) {
  const { arquivados } = single(await searchParams);
  const ctx = await getContext();
  const archived = arquivados === "1";
  const vehicles = await listVehiclesWithStatus(ctx.supabase, ctx.org.id, { archived });
  let mine = new Set<string>();
  let logsAll = canManage(ctx.role);
  if (ctx.role === "driver") { // veículos que estão com o motorista vêm primeiro
    const [ids, settings] = await Promise.all([
      currentDriverVehicleIds(ctx.supabase, ctx.org.id, ctx.user.id),
      ctx.supabase.from("org_fleet_settings").select("drivers_only_assigned").eq("org_id", ctx.org.id).maybeSingle<FleetSettings>(),
    ]);
    mine = ids;
    logsAll = !logsOnlyAssigned(mustData(settings, "regra de registro dos motoristas"), ctx.plan);
    vehicles.sort((a, b) => Number(mine.has(b.id)) - Number(mine.has(a.id)));
  }
  const max = ctx.plan?.max_vehicles;
  const full = max != null && ctx.vehicleCount >= max;
  return (
    <>
      <PageHeader
        eyebrow={ctx.org.name}
        title={archived ? "Veículos arquivados" : "Minha garagem"}
        description={<><span className="num">{ctx.vehicleCount}</span>{max != null && <> de <span className="num">{max}</span></>} {plural(max ?? ctx.vehicleCount, "veículo ativo", "veículos ativos")} no plano {ctx.plan?.name}</>}
        actions={canManage(ctx.role) && !archived ? (full ? <LinkButton href="/app/assinatura">Ver planos</LinkButton> : <LinkButton href="/app/veiculos/novo"><Plus className="size-4" /> Cadastrar veículo</LinkButton>) : undefined}
      />
      {full && !archived && canManage(ctx.role) && (
        <div className="mb-5"><Notice tone="info">Você já usa {max === 1 ? "a única vaga" : `as ${max} vagas`} do plano {ctx.plan?.name}. Para cadastrar outro veículo, mude de plano ou arquive um dos atuais (o histórico fica guardado).</Notice></div>
      )}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <StatusLegend />
        <Link href={archived ? "/app/garagem" : "/app/garagem?arquivados=1"} className="inline-flex min-h-11 items-center text-sm text-brand-700 underline decoration-accent-500/60 decoration-2 underline-offset-4 hover:decoration-accent-500">
          {archived ? "Ver veículos ativos" : "Ver arquivados"}
        </Link>
      </div>
      {vehicles.length === 0 ? (
        <EmptyState icon={<Warehouse className="size-6" />} title={archived ? "Nenhum veículo arquivado" : "Sua garagem está vazia"}
          description={archived ? undefined : "Cadastre seu primeiro veículo para receber o planejamento de manutenção preventiva."}
          action={!archived && canManage(ctx.role) ? <LinkButton href="/app/veiculos/novo"><Plus className="size-4" /> Cadastrar veículo</LinkButton> : undefined} />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {vehicles.map((v) => <VehicleCard key={v.id} v={v} canLog={!archived && (logsAll || mine.has(v.id))} canEdit={!archived && canManage(ctx.role)} />)}
        </div>
      )}
    </>
  );
}
