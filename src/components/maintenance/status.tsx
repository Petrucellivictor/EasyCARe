import type { MaintenanceStatus } from "@/lib/maintenance/engine";
import { STATUS_STYLE } from "@/lib/labels";

/** `solid`: selo branco para fundo escuro nos dois temas, onde a cor translúcida perde o contraste. */
export function StatusBadge({ status, className = "", solid = false }: { status: MaintenanceStatus; className?: string; solid?: boolean }) {
  const s = STATUS_STYLE[status];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[13px] ${solid ? "bg-white font-bold text-brand-950" : `font-medium ring-1 ring-inset ${s.badge}`} ${className}`}>
      <span className={`size-1.5 rounded-full ${s.dot}`} aria-hidden />
      {s.short}
    </span>
  );
}

const RING_COLOR: Record<MaintenanceStatus, string> = {
  ok: "var(--color-status-ok)", scheduled: "var(--color-status-scheduled)", soon: "var(--color-status-soon)",
  urgent: "var(--color-status-urgent)", overdue: "var(--color-status-overdue)", not_configured: "var(--color-status-none)", needs_baseline: "var(--color-status-none)",
};

/**
 * Anel de saúde preventiva: um segmento por item do plano, na cor do estado,
 * desenhado em sequência. O centro mostra o indicador (0–100). Não é laudo mecânico.
 */
export function HealthGauge({ score, statuses = [], size = 120, light = false }: { score: number | null; statuses?: MaintenanceStatus[]; size?: number; light?: boolean }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const n = statuses.length;
  const seg = n ? c / n : c;
  const gap = n > 1 ? Math.min(4, seg * 0.25) : 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={score == null ? "Indicador preventivo sem dados" : `Indicador preventivo ${score} de 100`}>
      <svg viewBox="0 0 100 100" className="size-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke={light ? "rgba(255,255,255,.1)" : "var(--color-slate-200)"} strokeWidth="8" />
        {n === 0 && score != null && (
          <circle cx="50" cy="50" r={r} fill="none" stroke="var(--color-brand-500)" strokeWidth="8" strokeLinecap="round" strokeDasharray={`${(c * score) / 100} ${c}`} style={{ animation: "ring-draw 1s var(--ease-out-soft) both" }} />
        )}
        {statuses.map((st, i) => (
          <circle key={i} cx="50" cy="50" r={r} fill="none" stroke={RING_COLOR[st]} strokeWidth="8"
            strokeDasharray={`${Math.max(0.5, seg - gap)} ${c}`} strokeDashoffset={-i * seg}
            style={{ animation: `ring-draw .9s ${150 + i * 90}ms var(--ease-out-soft) both` }} />
        ))}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <div className="num font-semibold" style={{ fontSize: size * 0.22 }}>{score ?? "—"}</div>
          {size >= 96 && <div className={`text-[11px] ${light ? "text-white/60" : "text-slate-500"}`}>preventivo</div>}
        </div>
      </div>
    </div>
  );
}

export function StatusLegend() {
  const order: MaintenanceStatus[] = ["ok", "scheduled", "soon", "urgent", "overdue"];
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] max-sm:gap-x-2.5 text-slate-500" aria-label="Legenda de status">
      {order.map((s) => (
        <li key={s} className="inline-flex items-center gap-1.5 max-sm:gap-1">
          <span className={`size-2 rounded-full ${STATUS_STYLE[s].dot}`} aria-hidden />
          {STATUS_STYLE[s].label}
        </li>
      ))}
    </ul>
  );
}
