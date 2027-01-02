import { TriangleAlert } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import { historyIndicator, type HistorySummary } from "@/lib/listings";
import { formatDate } from "@/lib/format";
import type { VehicleType } from "@/lib/types";
import { formatUsage, isWatercraft } from "@/lib/usage";

const TONE = { none: "bg-slate-300", few: "bg-slate-400", regular: "bg-status-ok", gaps: "bg-status-soon" } as const;

/** Indicador do histórico preventivo: só números agregados, autorizados pelo vendedor. */
export function HistoryPanel({ h, type }: { h: HistorySummary; type: VehicleType }) {
  const water = isWatercraft(type);
  const i = historyIndicator(h);
  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[22px] font-bold">Histórico de manutenção</h2>
        <span className="text-[13px] text-slate-600">Autorizado pelo vendedor</span>
      </div>
      {i.level === "none" ? <p className="mt-3 text-sm text-slate-600">{i.regularityText}</p> : (
        <>
          <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-4">
            <Item label="Serviços" value={String(h.services)} hint={h.by_workshop > 0 ? `${h.by_workshop} em oficina` : "Feitos por conta própria"} mono />
            <Item label="Último serviço" value={formatDate(h.last_date)} hint={`Desde ${formatDate(h.first_date)}`} mono />
            <Item label="Regularidade" value={i.regularityLabel} hint={i.regularityText} dot={TONE[i.level]} />
            <Item label="Preventivos" value={`${i.preventiveShare}%`} hint={`${h.preventive} de ${h.services} ligados ao plano preventivo`} mono />
          </dl>
          <div className="mt-5 h-2 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${i.preventiveShare}% dos serviços são preventivos`}>
            <div className="h-full origin-left animate-[bar-grow_.8s_var(--ease-out-soft)_both] rounded-full bg-accent-500" style={{ width: `${i.preventiveShare}%` }} />
          </div>
        </>
      )}
      {h.km_issues > 0 && <p className="mt-4 flex items-start gap-2 rounded-[10px] bg-status-urgent/12 p-3 text-sm text-status-urgent-ink"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {h.km_issues} {h.km_issues === 1 ? "registro tem" : "registros têm"} {water ? "menos horas de motor que" : "quilometragem menor que a de"} um serviço anterior. Vale perguntar ao vendedor.</p>}
      {h.km_corrections.length > 0 && (
        <div className="mt-4 flex items-start gap-2 rounded-[10px] bg-status-urgent/12 p-3 text-sm text-status-urgent-ink">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div>
            <p>O vendedor corrigiu {water ? "as horas de motor desta embarcação" : "a quilometragem deste veículo"} {h.km_corrections.length === 1 ? "uma vez" : <><span className="num">{h.km_corrections.length}</span> vezes</>}. Vale perguntar o motivo e conferir o painel.</p>
            <ul className="mt-1 space-y-0.5">
              {h.km_corrections.map((c, k) => <li key={k}><span className="num">{formatDate(c.corrected_at)}</span>: {c.from_km != null && <>de <span className="num">{formatUsage(c.from_km, type)}</span> </>}para <span className="num">{formatUsage(c.to_km, type)}</span></li>)}
            </ul>
          </div>
        </div>
      )}
      <p className="mt-4 text-[13px] leading-relaxed text-slate-600">
        {h.via_platform > 0 ? `${h.via_platform} ${h.via_platform === 1 ? "serviço foi lançado" : "serviços foram lançados"} pela própria oficina no EasyCARe; os demais foram informados pelo vendedor.` : "Serviços informados pelo vendedor."}{" "}
        Regular significa no máximo 12 meses seguidos sem serviço registrado. Não substitui vistoria.
      </p>
    </Card>
  );
}
function Item({ label, value, hint, mono, dot }: { label: string; value: string; hint: string; mono?: boolean; dot?: string }) {
  return (
    <div>
      <dt className="text-[13px] text-slate-600">{label}</dt>
      <dd className={`mt-1 flex items-center gap-2 text-lg leading-tight font-bold ${mono ? "num" : ""}`}>{dot && <span className={`size-2.5 shrink-0 rounded-full ${dot}`} aria-hidden />}{value}</dd>
      <dd className="mt-1 text-[13px] text-slate-600">{hint}</dd>
    </div>
  );
}
