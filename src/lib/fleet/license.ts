/** Validade da CNH: estado, gatilhos de aviso (30, 7 e 0 dias) e textos. Regras puras. */
import { diffDays, type IsoDate } from "@/lib/maintenance/dates";

export const LICENSE_CATEGORIES = ["ACC", "A", "B", "C", "D", "E", "AB", "AC", "AD", "AE"] as const;
export const LICENSE_DAYS_BEFORE = [30, 7, 0] as const;

export type LicenseState = "ok" | "soon" | "urgent" | "expired";
export function licenseState(expiresOn: IsoDate, today: IsoDate): { state: LicenseState; days: number } {
  const days = diffDays(today, expiresOn);
  return { days, state: days < 0 ? "expired" : days <= 7 ? "urgent" : days <= 30 ? "soon" : "ok" };
}

/** Janela atual (d30, d7, d0). Um dia sem job não perde o aviso; vencida conta como d0, uma única vez. */
export function licenseTrigger(days: number): string | null {
  if (days > 30) return null;
  return days <= 0 ? "d0" : days <= 7 ? "d7" : "d30";
}
/** A data entra na chave: ao renovar a CNH, os avisos recomeçam. */
export function licenseDedupeKey(recipientId: string, orgId: string, driverId: string, expiresOn: IsoDate, code: string) {
  return `cnh:${recipientId}:${orgId}:${driverId}:${expiresOn}:${code}`;
}
export function licenseMessage(a: { driverName: string; own: boolean; expiresOn: IsoDate; days: number }): { title: string; body: string } {
  const [y, m, d] = a.expiresOn.split("-");
  const date = `${d}/${m}/${y}`;
  const who = a.own ? "Sua CNH" : `A CNH de ${a.driverName}`;
  const title = a.own ? "Sua CNH" : `CNH de ${a.driverName}`;
  const tail = a.own ? "Renove e avise o gestor da conta para atualizar a data." : "Depois da renovação, atualize a data em Frota, Motoristas.";
  if (a.days < 0) return { title: `${title} está vencida`, body: `${who} venceu em ${date}. ${tail}` };
  if (a.days === 0) return { title: `${title} vence hoje`, body: `${who} vence hoje (${date}). ${tail}` };
  return { title: `${title} vence em ${a.days} ${a.days === 1 ? "dia" : "dias"}`, body: `${who} vence em ${date}. ${tail}` };
}
