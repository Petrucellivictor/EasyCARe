import type { MaintenanceStatus } from "@/lib/maintenance/engine";
import { STATUS_STYLE } from "@/lib/labels";
import type { UsageUnit } from "@/lib/usage";

export type RoadStop = { key: string; name: string; dueKm: number; status: MaintenanceStatus };

const COLOR: Partial<Record<MaintenanceStatus, string>> = {
  ok: "var(--color-status-ok)", scheduled: "var(--color-status-scheduled)", soon: "var(--color-status-soon)",
  urgent: "var(--color-status-urgent)", overdue: "var(--color-status-overdue)",
};
const fmt = (n: number) => Math.round(n).toLocaleString("pt-BR");

/**
 * "Estrada da manutenção": a quilometragem atual e as próximas paradas por km,
 * em escala real. A faixa clara cobre ~30 dias no ritmo médio informado.
 */
export function MaintenanceRoad({ currentKm, weeklyKm, stops, unit = "km", tone = "auto" }: { unit?: UsageUnit; currentKm: number; weeklyKm: number | null; stops: RoadStop[]; tone?: "auto" | "night" }) {
  const night = tone === "night";
  const valid = stops.filter((s) => Number.isFinite(s.dueKm));
  const kms = valid.map((s) => s.dueKm);
  const hours = unit === "h";
  const margin = hours ? 12 : 1200;
  const lo = Math.min(currentKm, ...kms) - margin;
  const hi = Math.max(currentKm + (hours ? 30 : 3000), ...kms) + margin;
  const span = hi - lo;
  const pct = (x: number) => `${(((x - lo) / span) * 100).toFixed(2)}%`;
  const step = (hours ? [5, 10, 20, 25, 50, 100, 200, 500, 1000] : [500, 1000, 2000, 2500, 5000, 10000, 20000, 50000]).find((s) => span / s <= 7) ?? 100000;
  const ticks: number[] = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) if ((t - lo) / span > 0.04 && (hi - t) / span > 0.04) ticks.push(t);
  const groups = new Map<number, RoadStop[]>();
  for (const s of valid) groups.set(s.dueKm, [...(groups.get(s.dueKm) ?? []), s]);
  const sev: MaintenanceStatus[] = ["overdue", "urgent", "soon", "scheduled", "ok"];
  const stations = [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([km, g], i) => {
    const worst = sev.find((st) => g.some((x) => x.status === st)) ?? "ok";
    return { km, up: i % 2 === 0, color: COLOR[worst] ?? "var(--color-status-none)", worst, label: g.length > 2 ? `${g[0].name} +${g.length - 1}` : g.map((x) => x.name).join(" + ") };
  });
  const windowKm = weeklyKm ? (weeklyKm / 7) * 30 : 0;

  const rows = [...stations.map((s) => ({ ...s, today: false })), { km: currentKm, color: "#2ec4b6", label: "Hoje", today: true }].sort((a, b) => a.km - b.km || (a.today ? 1 : -1));

  return (
    <div className="sm:-mx-2 sm:overflow-x-auto sm:px-2" role="img"
      aria-label={`Hoje ${fmt(currentKm)} ${unit}. ${stations.map((s) => `${s.label} com ${fmt(s.km)} ${unit}, ${STATUS_STYLE[s.worst].label.toLowerCase()}`).join(". ")}`}>
      {/* No celular a estrada fica de pé: nada cortado nem rolagem para o lado. */}
      <div className="relative mt-3 sm:hidden" aria-hidden>
        <div className={`absolute inset-y-0 left-0 w-7 rounded-full ${night ? "bg-[#14213a] ring-1 ring-white/10" : "bg-[#0e1a2b] dark:bg-[#1d2b44]"}`} />
        {rows.map((r) => (
          <div key={r.today ? "today" : r.km} className="relative flex min-h-12 items-center gap-3 py-1.5">
            <span className="grid w-7 shrink-0 place-items-center"><span className={`rounded-full border-[3px] border-[#0e1a2b] ${r.today ? "h-5 w-3.5 border-white" : "size-4"}`} style={{ background: r.color }} /></span>
            <span className={`min-w-0 flex-1 text-sm font-semibold ${r.today ? (night ? "text-[#2ec4b6]" : "text-brand-700") : night ? "text-white" : "text-ink"}`}>{r.label}</span>
            <span className={`num shrink-0 text-right text-sm ${night ? "text-white/70" : "text-slate-600"}`}>{fmt(r.km)} {unit}
              {!r.today && <span className={`block text-[13px] ${night ? "text-white/55" : "text-slate-500"}`}>{r.km >= currentKm ? `em ${fmt(r.km - currentKm)} ${unit}` : `há ${fmt(currentKm - r.km)} ${unit}`}</span>}</span>
          </div>
        ))}
      </div>
      <div className="relative h-[232px] min-w-[640px] max-sm:hidden" aria-hidden>
        <div className={`absolute inset-x-0 top-[98px] h-[46px] overflow-hidden rounded-full ${night ? "bg-[#14213a] ring-1 ring-white/10" : "bg-[#0e1a2b] dark:bg-[#1d2b44]"}`}>
          {windowKm > 0 && <div className="absolute inset-y-0 bg-[#2ec4b6]/30" style={{ left: pct(currentKm), width: `${((windowKm / span) * 100).toFixed(2)}%` }} />}
          <div className="absolute inset-x-0 top-[21px] h-[3px] animate-lane bg-[repeating-linear-gradient(90deg,#3c465b_0_30px,transparent_30px_56px)]" />
        </div>
        {ticks.map((t) => (
          <span key={t} className={`num absolute top-[152px] -translate-x-1/2 text-[13px] whitespace-nowrap ${night ? "text-white/55" : "text-slate-500"}`} style={{ left: pct(t) }}>{hours ? `${fmt(t)} h` : `${fmt(t / 1000)} mil`}</span>
        ))}
        {stations.map((s, i) => (
          <div key={s.km} className="absolute flex -translate-x-1/2 flex-col items-center" style={{ left: pct(s.km), top: s.up ? 22 : 102, animation: `pop .6s ${300 + i * 140}ms var(--ease-out-soft) both` }}>
            {s.up && <StationLabel label={s.label} km={s.km} color={s.color} />}
            {s.up && <span className="h-[22px] w-0.5" style={{ background: s.color }} />}
            <span className="size-4 rounded-full border-[3px] border-[#0e1a2b]" style={{ background: s.color, color: s.color, animation: ["overdue", "urgent"].includes(s.worst) ? "signal 2s ease-out infinite" : undefined }} />
            {!s.up && <span className="h-[22px] w-0.5" style={{ background: s.color }} />}
            {!s.up && <StationLabel label={s.label} km={s.km} color={s.color} />}
          </div>
        ))}
        <div className="absolute top-[103px] -translate-x-1/2" style={{ left: pct(currentKm), animation: "road-car 1.2s var(--ease-out-soft) both" }}>
          <svg width="58" height="36" viewBox="0 0 58 36"><rect x="3" y="5" width="52" height="26" rx="9" fill="#fff" /><rect x="30" y="8" width="11" height="20" rx="3" fill="#2ec4b6" /><rect x="10" y="9" width="8" height="18" rx="3" fill="#c9d3e6" /><rect x="50" y="8" width="4" height="6" rx="2" fill="#ffe08a" /><rect x="50" y="22" width="4" height="6" rx="2" fill="#ffe08a" /></svg>
        </div>
        <div className={`absolute top-[188px] -translate-x-1/2 text-sm font-semibold whitespace-nowrap ${night ? "text-[#2ec4b6]" : "text-brand-700"}`} style={{ left: pct(currentKm) }}>Hoje · <span className="num">{fmt(currentKm)}</span> {unit}</div>
      </div>
    </div>
  );
}

function StationLabel({ label, km, color }: { label: string; km: number; color: string }) {
  return (
    <span className="rounded-[10px] border bg-panel px-2.5 py-1.5 text-sm font-semibold whitespace-nowrap text-ink shadow-sm" style={{ borderColor: color }}>
      {label} <span className="num font-medium text-slate-500">{fmt(km)}</span>
    </span>
  );
}
