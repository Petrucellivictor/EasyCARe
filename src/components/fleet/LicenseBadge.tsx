import { licenseState, type LicenseState } from "@/lib/fleet/license";
import { formatDate } from "@/lib/format";

const STYLE: Record<LicenseState, string> = {
  ok: "bg-status-ok/12 text-status-ok-ink", soon: "bg-status-soon/15 text-status-soon-ink",
  urgent: "bg-status-urgent/12 text-status-urgent-ink", expired: "bg-status-overdue/12 text-status-overdue-ink",
};
export function LicenseBadge({ expiresOn, today }: { expiresOn: string; today: string }) {
  const { state, days } = licenseState(expiresOn, today);
  const text = state === "expired" ? `Vencida em ${formatDate(expiresOn)}` : days === 0 ? "Vence hoje" : state === "ok" ? `Válida até ${formatDate(expiresOn)}` : `Vence em ${days} ${days === 1 ? "dia" : "dias"}`;
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[13px] font-semibold whitespace-nowrap ${STYLE[state]}`} title={formatDate(expiresOn)}>{text}</span>;
}
