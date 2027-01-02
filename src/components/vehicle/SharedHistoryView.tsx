import { formatUsage, usageCopy, usageUnit } from "@/lib/usage";
import { BadgeCheck, CalendarRange, Gauge, ShieldCheck, TriangleAlert, Wrench } from "lucide-react";
import { historyInsights, type SharedReport } from "@/lib/share";
import { Card } from "@/components/ui/primitives";
import { Silhouette } from "@/components/vehicle/Silhouette";
import { Plate } from "@/components/vehicle/Plate";
import { Odometer } from "@/components/vehicle/Odometer";
import { VehicleTypeIcon } from "@/components/vehicle/VehicleTypeIcon";
import { PrintButton } from "@/app/app/veiculos/[id]/imprimir/PrintButton";
import { FUEL_LABEL, PERFORMER_LABEL, TRANSMISSION_LABEL, VEHICLE_TYPE_LABEL } from "@/lib/labels";
import { formatBRL, formatDate, plural } from "@/lib/format";

/** Histórico público do veículo (link de venda). Só recebe os campos já filtrados pelo banco. */
export function SharedHistoryView({ report }: { report: SharedReport }) {
  const v = report.vehicle;
  const ins = historyInsights(report.records, report.include_costs);
  const records = [...report.records].reverse();
  const years = v.manufacture_year && v.model_year ? `${v.manufacture_year}/${v.model_year}` : v.model_year ?? v.manufacture_year;

  return (
    <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-10 print:max-w-none print:p-0">
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">Compartilhado pelo proprietário pelo EasyCARe · link válido até <span className="num">{formatDate(report.expires_at)}</span></p>
        <PrintButton />
      </div>

      <section className="relative mb-6 overflow-hidden rounded-2xl bg-rail text-white print:rounded-none">
        <Silhouette type={v.vehicle_type} tone="night" className="absolute right-[-4%] bottom-[-14px] w-[min(520px,62%)] opacity-90 max-sm:opacity-40" />
        <div className="relative p-6 sm:p-8">
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm text-white/65">
            <span className="inline-flex items-center gap-1.5"><VehicleTypeIcon type={v.vehicle_type} className="size-4" /> {VEHICLE_TYPE_LABEL[v.vehicle_type]}</span>
            {report.is_demo && <span className="rounded-md bg-[#2ec4b6] px-1.5 py-0.5 text-[13px] font-semibold text-[#0e1a2b]">DEMO</span>}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <h1 className="text-[30px] leading-[1.05] font-bold  sm:text-[40px]">{v.make_name} {v.model_name}</h1>
            {v.plate && <Plate plate={v.plate} size="lg" />}
          </div>
          <p className="mt-3 text-[15px] text-white/70">
            {[v.version_name, years, v.fuel ? FUEL_LABEL[v.fuel] : null, v.transmission ? TRANSMISSION_LABEL[v.transmission] : null].filter(Boolean).join(" · ")}
          </p>
          <div className="mt-6 sm:max-w-[55%]">
            <Odometer km={v.current_km} unit={usageUnit(v.vehicle_type)} className="text-[30px] sm:text-[38px]" />
            <div className="mt-2 text-[13px] text-white/55">{usageUnit(v.vehicle_type) === "h" ? "Horas de motor informadas em" : "Quilometragem informada em"} {formatDate(v.current_km_updated_at)} · <span className="num">{report.odometer_readings}</span> {plural(report.odometer_readings, "leitura registrada", "leituras registradas")}</div>
          </div>
        </div>
      </section>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Insight icon={<Wrench className="size-4" />} label="Serviços registrados" value={String(ins.services)} />
        <Insight icon={<BadgeCheck className="size-4" />} label="Feitos por oficina" value={String(ins.byWorkshop)}
          hint={ins.viaPlatform > 0 ? `${ins.viaPlatform} ${plural(ins.viaPlatform, "lançado", "lançados")} pela própria oficina no EasyCARe` : undefined} />
        <Insight icon={<CalendarRange className="size-4" />} label="Período" value={ins.firstDate ? `${formatDate(ins.firstDate).slice(-4)}–${formatDate(ins.lastDate).slice(-4)}` : "—"} />
        {ins.totalCents != null
          ? <Insight icon={<Gauge className="size-4" />} label="Investido em manutenção" value={formatBRL(ins.totalCents)} />
          : <Insight icon={<Gauge className="size-4" />} label={usageUnit(v.vehicle_type) === "h" ? "Horas na última revisão" : "Km na última revisão"} value={records[0] ? formatUsage(records[0].km, v.vehicle_type) : "—"} />}
      </div>

      {ins.services > 0 && (
        <div className={`mb-6 flex items-start gap-3 rounded-xl p-4 text-sm ${ins.kmConsistent ? "bg-accent-50 text-accent-700 dark:bg-accent-500/10" : "bg-status-urgent/12 text-status-urgent-ink"}`}>
          {ins.kmConsistent ? <ShieldCheck className="mt-0.5 size-5 shrink-0" /> : <TriangleAlert className="mt-0.5 size-5 shrink-0" />}
          <p>{ins.kmConsistent
            ? `${usageUnit(v.vehicle_type) === "h" ? "As horas de motor crescem" : "A quilometragem cresce"} de forma coerente ao longo das datas dos serviços.`
            : `${ins.kmIssues} ${plural(ins.kmIssues, "registro tem", "registros têm")} ${usageUnit(v.vehicle_type) === "h" ? "menos horas de motor que um serviço anterior" : "quilometragem menor que a de um serviço anterior"}. Vale perguntar ao proprietário.`}</p>
        </div>
      )}

      {report.km_corrections.length > 0 && (
        <div className="mb-6 flex items-start gap-3 rounded-xl bg-status-urgent/12 p-4 text-sm text-status-urgent-ink">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
          <div>
            <p>O proprietário corrigiu {usageCopy(v.vehicle_type).the} {usageUnit(v.vehicle_type) === "h" ? "desta embarcação" : "deste veículo"} {report.km_corrections.length === 1 ? "uma vez" : <><span className="num">{report.km_corrections.length}</span> vezes</>}. Vale perguntar o motivo e conferir o painel.</p>
            <ul className="mt-1.5 space-y-0.5">
              {report.km_corrections.map((c, i) => <li key={i}><span className="num">{formatDate(c.corrected_at)}</span>: {c.from_km != null && <>de <span className="num">{formatUsage(c.from_km, v.vehicle_type)}</span> </>}para <span className="num">{formatUsage(c.to_km, v.vehicle_type)}</span></li>)}
            </ul>
          </div>
        </div>
      )}

      <h2 className="mb-3 text-lg font-bold">Linha do tempo</h2>
      {records.length === 0 ? (
        <Card className="p-6 text-sm text-slate-600">O proprietário ainda não registrou serviços para este veículo.</Card>
      ) : (
        <ol className="relative space-y-3 border-l-2 border-slate-200 pl-6">
          {records.map((r, i) => (
            <li key={i} className="relative break-inside-avoid">
              <span className={`absolute -left-[33px] top-5 size-4 rounded-full ring-4 ring-surface ${r.performer_type === "workshop" ? "bg-[#2ec4b6]" : "bg-brand-600"}`} aria-hidden />
              <Card className="p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-[13px] text-slate-500"><span className="num">{formatDate(r.performed_at)}</span> · <span className="num">{formatUsage(r.km, v.vehicle_type)}</span> · {PERFORMER_LABEL[r.performer_type]}{r.provider_name ? ` · ${r.provider_name}` : ""}</div>
                    <h3 className="mt-0.5 font-semibold">{r.title}</h3>
                  </div>
                  <div className="flex items-center gap-2">
                    {r.via_workshop_order && <span className="inline-flex items-center gap-1 rounded-full bg-accent-50 px-2.5 py-0.5 text-[11px] font-bold text-accent-700 dark:bg-accent-500/15"><BadgeCheck className="size-3.5" /> Lançado pela oficina</span>}
                    {r.total_cost_cents != null && <span className="num font-semibold">{formatBRL(r.total_cost_cents)}</span>}
                  </div>
                </div>
                {r.items.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{r.items.map((n) => <span key={n} className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[13px] text-brand-800">{n}</span>)}</div>}
                {r.parts.length > 0 && <p className="mt-2 text-[13px] text-slate-600">Peças: {r.parts.map((p) => [p.name, p.brand].filter(Boolean).join(" ")).join("; ")}</p>}
              </Card>
            </li>
          ))}
        </ol>
      )}

      <p className="mt-8 text-[11px] leading-relaxed text-slate-500">
        Histórico gerado pelo EasyCARe a partir dos registros informados pelo proprietário e por oficinas. Os serviços marcados como “Lançado pela oficina”
        vieram de uma ordem de serviço da oficina dentro do EasyCARe; os demais foram informados pelo proprietário. Este documento não substitui vistoria
        cautelar, laudo de procedência ou garantia mecânica. Registros anulados não aparecem.
      </p>
    </main>
  );
}

function Insight({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: string; hint?: string }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-1.5 text-[13px] text-slate-500">{icon} {label}</div>
      <div className="num mt-1 text-xl font-bold">{value}</div>
      {hint && <div className="mt-1 text-[11px] text-slate-500">{hint}</div>}
    </Card>
  );
}
