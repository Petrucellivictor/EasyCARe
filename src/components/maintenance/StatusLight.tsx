import { BatteryCharging, Cog, Fan, Ship, Disc3, Droplets, Gauge, Thermometer, Zap, CircleDot, Wrench, type LucideIcon } from "lucide-react";
import type { MaintenanceStatus } from "@/lib/maintenance/engine";
import { PartShot } from "@/components/twin/PartShot";

const ICON: Record<string, LucideIcon> = {
  engine: Droplets, transmission: Cog, brakes: Disc3, cooling: Thermometer, suspension_steering: Gauge, electrical: Zap, tires: CircleDot, other: Wrench,
  high_voltage: BatteryCharging, hull: Ship, propulsion: Fan,
};
const TONE: Record<MaintenanceStatus, string> = {
  ok: "text-status-ok-ink bg-status-ok/14 ring-status-ok/35",
  scheduled: "text-status-scheduled-ink bg-status-scheduled/14 ring-status-scheduled/35",
  soon: "text-status-soon-ink bg-status-soon/16 ring-status-soon/45",
  urgent: "text-status-urgent-ink bg-status-urgent/14 ring-status-urgent/40 animate-signal",
  overdue: "text-status-overdue-ink bg-status-overdue/14 ring-status-overdue/40 animate-signal",
  not_configured: "text-slate-500 bg-slate-100 ring-slate-200",
  needs_baseline: "text-slate-600 bg-slate-100 ring-slate-300",
};

/** A peça do sistema em 3D, na cor do estado. O ícone entra quando não há peça própria ou WebGL. */
export function StatusLight({ status, system, size = "md" }: { status: MaintenanceStatus; system?: string | null; size?: "sm" | "md" }) {
  const Icon = ICON[system ?? "other"] ?? Wrench;
  const icon = (
    <span aria-hidden className={`grid shrink-0 place-items-center ring-1 ring-inset ${size === "sm" ? "size-8 rounded-[10px]" : "size-10 rounded-xl"} ${TONE[status]}`}>
      <Icon className={size === "sm" ? "size-4" : "size-[18px]"} strokeWidth={2} />
    </span>
  );
  return <PartShot system={system ?? "other"} status={status} fallback={icon} className={size === "sm" ? "size-11" : "size-14"} />;
}
