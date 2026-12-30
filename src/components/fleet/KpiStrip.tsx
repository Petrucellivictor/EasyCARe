import { kpiView, type FleetKpis, type KpiView } from "@/lib/fleet/dashboard";
import { formatBRL, formatNumber } from "@/lib/format";
import { Card } from "@/components/ui/primitives";

const pct = (v: number) => `${Math.round(v * 100)}%`;

export function KpiStrip({ kpis, total }: { kpis: FleetKpis; total: number }) {
  const v = kpiView(kpis);
  return (
    <Card className="mb-6 p-5 sm:p-6">
      <h2 className="text-lg font-bold">Indicadores</h2>
      <p className="mt-0.5 text-sm text-slate-500">Últimos 12 meses, só com o que foi registrado na conta.</p>
      <dl className="mt-5 grid gap-6 sm:grid-cols-3 sm:divide-x sm:divide-slate-200">
        <Kpi label="Serviços feitos no prazo" view={v.onTime} unit="repetições de serviço" className="sm:pr-6"
          base={`${kpis.on_time} de ${kpis.cycles} repetições dentro do intervalo configurado, por km e por tempo.`} />
        <Kpi label="Serviços do plano" view={v.plan} unit="serviços" className="sm:px-6"
          base={`${kpis.plan_services} de ${kpis.services} serviços incluem um item do plano de manutenção. O restante foi feito fora dele, como reparos.`} />
        <div className="sm:pl-6">
          <dt className="text-sm text-slate-600">Custo médio por km</dt>
          {v.costPerKmCents != null
            ? <dd><div className="num mt-2 text-[30px] leading-none font-semibold tracking-tight">{formatBRL(Math.round(v.costPerKmCents))}</div>
                <p className="mt-2 text-xs text-slate-500">Manutenção e combustível em {formatNumber(kpis.cost_km)} km. Base: {kpis.cost_vehicles} de {total} veículos com km suficiente.</p></dd>
            : <dd className="mt-2 text-sm text-slate-500">Ainda não há km suficiente. É preciso um veículo com 30 dias e 300 km acompanhados.</dd>}
        </div>
      </dl>
    </Card>
  );
}

function Kpi({ label, view, base, unit, className = "" }: { label: string; view: KpiView; base: string; unit: string; className?: string }) {
  return (
    <div className={className}>
      <dt className="text-sm text-slate-600">{label}</dt>
      {view.value != null ? (
        <dd>
          <div className="num mt-2 text-[30px] leading-none font-semibold tracking-tight">{pct(view.value)}</div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200" aria-hidden><div className="h-full rounded-full bg-accent-500" style={{ width: pct(view.value) }} /></div>
          <p className="mt-2 text-xs text-slate-500">{base}</p>
        </dd>
      ) : <dd className="mt-2 text-sm text-slate-500">Aparece a partir de {view.needed} {unit}. Até agora: {view.sample}.</dd>}
    </div>
  );
}
