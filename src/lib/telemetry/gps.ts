/**
 * Distância de uma viagem a partir das posições do celular. Roda só no aparelho.
 * Guarda apenas o último ponto aceito (para medir o próximo trecho) e a soma;
 * nenhuma coordenada é enviada ou salva.
 */
export interface Fix { lat: number; lng: number; accuracy: number; at: number } // at em ms
export interface TripState { anchor: Fix | null; meters: number; accepted: number; ignored: number; outliers: number; gaps: number }

export const GPS = {
  maxAccuracyM: 50,      // posição pior que isso é descartada
  minStepM: 15,          // parado, o GPS "dança": só conta quando sai deste raio
  maxSpeedMs: 160 / 3.6, // acima disso é erro de leitura
  gapMs: 60_000,         // sem sinal por mais de um minuto
  maxOutliers: 3,        // três erros seguidos: recomeça do ponto novo, sem somar
} as const;

export const newTrip = (meters = 0): TripState => ({ anchor: null, meters, accepted: 0, ignored: 0, outliers: 0, gaps: 0 });

const rad = (d: number) => (d * Math.PI) / 180;
export function haversineM(a: Pick<Fix, "lat" | "lng">, b: Pick<Fix, "lat" | "lng">): number {
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function addFix(s: TripState, f: Fix): TripState {
  const valid = [f.lat, f.lng, f.accuracy, f.at].every(Number.isFinite) && Math.abs(f.lat) <= 90 && Math.abs(f.lng) <= 180;
  if (!valid || f.accuracy <= 0 || f.accuracy > GPS.maxAccuracyM) return { ...s, ignored: s.ignored + 1 };
  if (!s.anchor) return { ...s, anchor: f, accepted: s.accepted + 1 };
  const dt = f.at - s.anchor.at;
  if (dt <= 0) return { ...s, ignored: s.ignored + 1 };
  const d = haversineM(s.anchor, f);
  if (d < Math.max(GPS.minStepM, (s.anchor.accuracy + f.accuracy) / 2)) {
    // Parado: o ponto de referência fica, mas o relógio anda. Assim o próximo trecho mede a velocidade certa.
    return { ...s, anchor: { ...s.anchor, at: f.at }, outliers: 0, ignored: s.ignored + 1 };
  }
  if (d / (dt / 1000) > GPS.maxSpeedMs) {
    const outliers = s.outliers + 1;
    return outliers >= GPS.maxOutliers
      ? { ...s, anchor: f, outliers: 0, ignored: s.ignored + 1 }
      : { ...s, outliers, ignored: s.ignored + 1 };
  }
  // Depois de uma falha de sinal, soma a linha reta: nunca maior que o caminho real.
  return { ...s, anchor: f, meters: s.meters + d, accepted: s.accepted + 1, outliers: 0, gaps: s.gaps + (dt > GPS.gapMs ? 1 : 0) };
}

/** Quilômetros com uma casa, o único número que sai do aparelho (junto dos horários). */
export const tripKm = (s: Pick<TripState, "meters">) => Math.round(s.meters / 100) / 10;

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), sec = total % 60;
  return `${h > 0 ? `${h}:` : ""}${String(m).padStart(h > 0 ? 2 : 1, "0")}:${String(sec).padStart(2, "0")}`;
}

/** Viagem guardada no aparelho para não se perder ao recarregar. Sem posição. */
export interface SavedTrip { key: string; startedAt: number; endedAt: number; meters: number }
export function parseSavedTrip(raw: string | null): SavedTrip | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== "object" || v === null) return null;
    const { key, startedAt, endedAt, meters } = v as Record<string, unknown>;
    return typeof key === "string" && typeof startedAt === "number" && typeof endedAt === "number" && typeof meters === "number" && endedAt > startedAt && meters >= 0
      ? { key, startedAt, endedAt, meters } : null;
  } catch { return null; }
}
