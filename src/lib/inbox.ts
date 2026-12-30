/** Caixa de solicitações da oficina: prioridade por tempo de espera. */
export type WaitLevel = "fresh" | "waiting" | "late";

/** Até 4 h: recente. Até 24 h: aguardando. Mais que isso: atrasado. */
export function waitLevel(sinceIso: string, now = new Date()): WaitLevel {
  const h = (now.getTime() - new Date(sinceIso).getTime()) / 3_600_000;
  if (h < 4) return "fresh";
  return h < 24 ? "waiting" : "late";
}

export function waitLabel(sinceIso: string, now = new Date()): string {
  const min = Math.max(0, Math.floor((now.getTime() - new Date(sinceIso).getTime()) / 60_000));
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? "há 1 dia" : `há ${d} dias`;
}

/**
 * Mediana, em horas, entre o pedido de agendamento e a primeira resposta da
 * oficina. Pedidos ainda sem resposta não entram.
 */
export function medianResponseHours(pairs: { requestedAt: string; respondedAt: string | null }[]): number | null {
  const hours = pairs
    .filter((p): p is { requestedAt: string; respondedAt: string } => p.respondedAt != null)
    .map((p) => (new Date(p.respondedAt).getTime() - new Date(p.requestedAt).getTime()) / 3_600_000)
    .filter((h) => h >= 0)
    .sort((a, b) => a - b);
  if (hours.length === 0) return null;
  const mid = Math.floor(hours.length / 2);
  return hours.length % 2 ? hours[mid] : (hours[mid - 1] + hours[mid]) / 2;
}

export function formatHours(h: number): string {
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `${h < 10 ? h.toFixed(1).replace(".", ",") : Math.round(h)} h`;
  return `${Math.round(h / 24)} dias`;
}

/** Início da janela de N dias atrás (ISO). */
export function daysAgoIso(days: number, now = new Date()): string {
  return new Date(now.getTime() - days * 86_400_000).toISOString();
}
