import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, CalendarRange, Gauge, ShieldCheck, TriangleAlert, Wrench } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { hashToken } from "@/lib/tokens";
import { historyInsights, parseSharedReport } from "@/lib/share";
import { Card, buttonClass } from "@/components/ui/primitives";
import { Silhouette } from "@/components/vehicle/Silhouette";
import { Plate } from "@/components/vehicle/Plate";
import { Odometer } from "@/components/vehicle/Odometer";
import { VehicleTypeIcon } from "@/components/vehicle/VehicleTypeIcon";
import { PrintButton } from "@/app/app/veiculos/[id]/imprimir/PrintButton";
import { FUEL_LABEL, PERFORMER_LABEL, TRANSMISSION_LABEL, VEHICLE_TYPE_LABEL } from "@/lib/labels";
import { formatBRL, formatDate, formatKm } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Histórico do veículo", robots: { index: false, follow: false }, referrer: "no-referrer" };

const CLOSED = {
  not_found: { title: "Histórico não encontrado", text: "O endereço pode estar incompleto. Peça um novo link a quem enviou." },
  revoked: { title: "Este link foi desativado", text: "O proprietário encerrou o compartilhamento. Se ainda tiver interesse, peça um novo link." },
  expired: { title: "Este link expirou", text: "O prazo de compartilhamento terminou. Peça um novo link ao proprietário." },
} as const;

export default async function SharedHistoryPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await createClient();
  const { data, error } = /^[A-Za-z0-9_-]{20,100}$/.test(token)
    ? await supabase.rpc("shared_vehicle_report", { p_token_hash: hashToken(token) })
    : { data: null, error: null };
  const report = parseSharedReport(error ? null : data);

  if (report.status !== "ok") {
    const c = CLOSED[report.status];
    return (
      <main className="mx-auto max-w-lg px-4 py-16">
        <Card className="p-6">
          <h1 className="mb-2 text-xl font-extrabold">{c.title}</h1>
          <p className="text-sm text-slate-600">{c.text}</p>
          <Link href="/" className={buttonClass("secondary", "mt-5")}>Conhecer o EasyCARe</Link>
        </Card>
      </main>
    );
  }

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

      <section className="relative mb-6 overflow-hidden rounded-[26px] bg-rail text-white print:rounded-none">
        <Silhouette type={v.vehicle_type} tone="night" className="absolute right-[-4%] bottom-[-14px] w-[min(520px,62%)] opacity-90 max-sm:opacity-40" />
        <div className="relative p-6 sm:p-8">
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm text-white/65">
            <span className="inline-flex items-center gap-1.5"><VehicleTypeIcon type={v.vehicle_type} className="size-4" /> {VEHICLE_TYPE_LABEL[v.vehicle_type]}</span>
            {report.is_demo && <span className="rounded-md bg-[#2ec4b6] px-1.5 py-0.5 text-xs font-semibold text-[#0e1a2b]">DEMO</span>}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <h1 className="text-[30px] leading-[1.05] font-extrabold tracking-[-0.03em] sm:text-[40px]">{v.make_name} {v.model_name}</h1>
            {v.plate && <Plate plate={v.plate} size="lg" />}
          </div>
          <p className="mt-3 text-[15px] text-white/70">
            {[v.version_name, years, v.fuel ? FUEL_LABEL[v.fuel] : null, v.transmission ? TRANSMISSION_LABEL[v.transmission] : null].filter(Boolean).join(" · ")}
          </p>
          <div className="mt-6">
            <Odometer km={v.current_km} className="text-[30px] sm:text-[38px]" />
            <div className="mt-2 text-xs text-white/55">Quilometragem informada em {formatDate(v.current_km_updated_at)} · <span className="num">{report.odometer_readings}</span> leitura(s) registradas</div>
          </div>
        </div>
      </section>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Insight icon={<Wrench className="size-4" />} label="Serviços registrados" value={String(ins.services)} />
        <Insight icon={<BadgeCheck className="size-4" />} label="Feitos por oficina" value={String(ins.byWorkshop)}
          hint={ins.viaPlatform > 0 ? `${ins.viaPlatform} lançado(s) pela própria oficina no EasyCARe` : undefined} />
        <Insight icon={<CalendarRange className="size-4" />} label="Período" value={ins.firstDate ? `${formatDate(ins.firstDate).slice(-4)}–${formatDate(ins.lastDate).slice(-4)}` : "—"} />
        {ins.totalCents != null
          ? <Insight icon={<Gauge className="size-4" />} label="Investido em manutenção" value={formatBRL(ins.totalCents)} />
          : <Insight icon={<Gauge className="size-4" />} label="Km na última revisão" value={records[0] ? formatKm(records[0].km) : "—"} />}
      </div>

      {ins.services > 0 && (
        <div className={`mb-6 flex items-start gap-3 rounded-[18px] p-4 text-sm ${ins.kmConsistent ? "bg-accent-50 text-accent-700 dark:bg-accent-500/10" : "bg-status-urgent/12 text-status-urgent-ink"}`}>
          {ins.kmConsistent ? <ShieldCheck className="mt-0.5 size-5 shrink-0" /> : <TriangleAlert className="mt-0.5 size-5 shrink-0" />}
          <p>{ins.kmConsistent
            ? "A quilometragem cresce de forma coerente ao longo das datas dos serviços."
            : `${ins.kmIssues} registro(s) têm quilometragem menor que a de um serviço anterior. Vale perguntar ao proprietário.`}</p>
        </div>
      )}

      <h2 className="mb-3 text-lg font-extrabold">Linha do tempo</h2>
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
                    <div className="text-xs text-slate-500"><span className="num">{formatDate(r.performed_at)}</span> · <span className="num">{formatKm(r.km)}</span> · {PERFORMER_LABEL[r.performer_type]}{r.provider_name ? ` · ${r.provider_name}` : ""}</div>
                    <h3 className="mt-0.5 font-semibold">{r.title}</h3>
                  </div>
                  <div className="flex items-center gap-2">
                    {r.via_workshop_order && <span className="inline-flex items-center gap-1 rounded-full bg-accent-50 px-2.5 py-0.5 text-[11px] font-bold text-accent-700 dark:bg-accent-500/15"><BadgeCheck className="size-3.5" /> Lançado pela oficina</span>}
                    {r.total_cost_cents != null && <span className="num font-semibold">{formatBRL(r.total_cost_cents)}</span>}
                  </div>
                </div>
                {r.items.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{r.items.map((n) => <span key={n} className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs text-brand-800">{n}</span>)}</div>}
                {r.parts.length > 0 && <p className="mt-2 text-xs text-slate-600">Peças: {r.parts.map((p) => [p.name, p.brand].filter(Boolean).join(" ")).join("; ")}</p>}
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
      <div className="flex items-center gap-1.5 text-xs text-slate-500">{icon} {label}</div>
      <div className="num mt-1 text-xl font-bold">{value}</div>
      {hint && <div className="mt-1 text-[11px] text-slate-500">{hint}</div>}
    </Card>
  );
}
