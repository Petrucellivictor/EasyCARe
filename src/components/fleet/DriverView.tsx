import { ClipboardCheck, Gauge, IdCard, KeyRound } from "lucide-react";
import type { getContext } from "@/lib/auth";
import { listVehiclesWithStatus } from "@/lib/queries";
import { currentDriverVehicleIds, logsOnlyAssigned, type FleetSettings } from "@/lib/fleet/drivers";
import { Card, EmptyState, LinkButton, Notice, PageHeader } from "@/components/ui/primitives";
import { VehicleCard } from "@/components/vehicle/VehicleCard";
import { LicenseBadge } from "./LicenseBadge";
import { todayIso } from "@/lib/format";

/** Tela do motorista: os veículos dele, a CNH dele e as ações do dia. Sem custos da frota. */
export async function DriverView({ ctx }: { ctx: Awaited<ReturnType<typeof getContext>> }) {
  const [ids, all, { data: license }, { data: settings }] = await Promise.all([
    currentDriverVehicleIds(ctx.supabase, ctx.org.id, ctx.user.id),
    listVehiclesWithStatus(ctx.supabase, ctx.org.id),
    ctx.supabase.from("driver_licenses").select("category, expires_on").eq("org_id", ctx.org.id).eq("user_id", ctx.user.id).maybeSingle(),
    ctx.supabase.from("org_fleet_settings").select("drivers_only_assigned").eq("org_id", ctx.org.id).maybeSingle(),
  ]);
  const mine = all.filter((v) => ids.has(v.id));
  const restricted = logsOnlyAssigned(settings as FleetSettings | null, ctx.plan);
  const cnh = license as { category: string; expires_on: string } | null;
  return (
    <>
      <PageHeader eyebrow={ctx.org.name} title="Meus veículos" description="Os veículos que estão com você hoje." actions={<LinkButton href="/app/garagem" variant="secondary">Ver todos da conta</LinkButton>} />
      {cnh && (
        <Card className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-3 p-4 sm:px-5">
          <span className="grid size-11 place-items-center rounded-xl bg-brand-50 text-brand-700"><IdCard className="size-5" aria-hidden /></span>
          <div className="min-w-40 flex-1"><div className="font-semibold">Sua CNH, categoria {cnh.category}</div><p className="text-sm text-slate-500">Data informada pelo gestor da conta.</p></div>
          <LicenseBadge expiresOn={cnh.expires_on} today={todayIso()} />
        </Card>
      )}
      {restricted && <div className="mb-6"><Notice>Nesta conta, você registra km, serviços e checklists e responde à oficina só nos veículos que estão com você. Os outros veículos da conta ficam só para consulta.</Notice></div>}
      {mine.length === 0 ? (
        <EmptyState icon={<KeyRound className="size-6" />} title="Nenhum veículo com você hoje" description="Quando o gestor colocar você como motorista, o veículo aparece aqui." action={<LinkButton href="/app/garagem" variant="secondary">Abrir a garagem</LinkButton>} />
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {mine.map((v) => (
            <li key={v.id}>
              <VehicleCard v={v} canLog />
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <LinkButton href={`/app/veiculos/${v.id}/checklist`} variant="secondary"><ClipboardCheck className="size-4" aria-hidden /> Checklist</LinkButton>
                <LinkButton href={`/app/veiculos/${v.id}?aba=visao#km`} variant="secondary"><Gauge className="size-4" aria-hidden /> Atualizar km</LinkButton>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
