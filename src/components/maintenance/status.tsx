import type { MaintenanceStatus } from "@/lib/maintenance/engine";
import { STATUS_STYLE } from "@/lib/labels";

export function StatusBadge({ status, className = "" }: { status: MaintenanceStatus; className?: string }) {
  const s = STATUS_STYLE[status];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${s.badge} ${className}`}>
      <span className={`size-1.5 rounded-full ${s.dot}`} aria-hidden />
      {s.short}
    </span>
  );
}

/** Indicador circular de saúde preventiva (0–100). Não é laudo mecânico. */
export function HealthGauge({ score, size = 120 }: { score: number | null; size?: number }) {
  const r = 44;
  const c = 2 * Math.PI * r;
  const pct = score == null ? 0 : score / 100;
  const color = score == null ? "#cbd5e1" : score >= 85 ? "#16a34a" : score >= 70 ? "#2563eb" : score >= 50 ? "#eab308" : score >= 30 ? "#f97316" : "#dc2626";
  return (
    <div className="relative" style={{ width: size, height: size }} role="img" aria-label={score == null ? "Indicador preventivo sem dados" : `Indicador preventivo ${score} de 100`}>
      <svg viewBox="0 0 100 100" className="size-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="#e2e8f0" strokeWidth="9" />
        <circle cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - pct)} style={{ transition: "stroke-dashoffset .8s ease" }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <div className="num text-2xl font-semibold">{score ?? "—"}</div>
          <div className="text-[10px] uppercase tracking-wider text-slate-500">preventivo</div>
        </div>
      </div>
    </div>
  );
}

export function StatusLegend() {
  const order: MaintenanceStatus[] = ["ok", "scheduled", "soon", "urgent", "overdue"];
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600" aria-label="Legenda de status">
      {order.map((s) => (
        <li key={s} className="inline-flex items-center gap-1.5">
          <span className={`size-2 rounded-full ${STATUS_STYLE[s].dot}`} aria-hidden />
          {STATUS_STYLE[s].label}
        </li>
      ))}
    </ul>
  );
}
