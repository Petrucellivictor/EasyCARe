"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { CircleCheck, Loader2, Navigation, Satellite, Square } from "lucide-react";
import type { TripResponse } from "@/app/app/veiculos/[id]/viagem/actions";
import { addFix, formatDuration, newTrip, parseSavedTrip, tripKm, type SavedTrip, type TripState } from "@/lib/telemetry/gps";
import { sessionMessage } from "@/lib/session-ended";
import { formatKm, nowMs } from "@/lib/format";
import { ConfirmForm } from "@/components/ui/ConfirmForm";
import { ErrorText } from "@/components/ui/form";
import { Button, Notice } from "@/components/ui/primitives";

const EVENT = "ec-viagem";
const kmText = (km: number) => km.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const PERMISSION = "O navegador bloqueou a localização. Libere nas configurações do site e tente de novo.";

/** O armazenamento guarda só id, horários e soma: serve para não perder a viagem se a página recarregar. */
function useSaved(storageKey: string): [SavedTrip | null, (t: SavedTrip | null) => void] {
  const raw = useSyncExternalStore(
    (cb) => { window.addEventListener(EVENT, cb); window.addEventListener("storage", cb); return () => { window.removeEventListener(EVENT, cb); window.removeEventListener("storage", cb); }; },
    () => { try { return localStorage.getItem(storageKey); } catch { return null; } }, () => null);
  const save = useCallback((t: SavedTrip | null) => {
    try { if (t) localStorage.setItem(storageKey, JSON.stringify(t)); else localStorage.removeItem(storageKey); } catch { /* sem armazenamento: a viagem fica só na memória */ }
    window.dispatchEvent(new Event(EVENT));
  }, [storageKey]);
  return [useMemo(() => parseSavedTrip(raw), [raw]), save];
}

export function TripRecorder({ save, storageKey }: { save: (trip: { key: string; km: number; startedAt: number; endedAt: number }) => Promise<TripResponse>; storageKey: string }) {
  const [saved, store] = useSaved(storageKey);
  const [trip, setTrip] = useState<TripState | null>(null); // não nulo = gravando
  const [now, setNow] = useState(0);
  const [startedAt, setStartedAt] = useState(0);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [awake, setAwake] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ error: string; final: boolean } | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<{ addedKm: number; km: number; tripKm: number } | null>(null);
  const live = useRef<{ watch: number; state: TripState; key: string; startedAt: number; storedAt: number } | null>(null);
  const lock = useRef<WakeLockSentinel | null>(null);
  const recording = trip !== null;
  const top = useRef<HTMLDivElement | null>(null);
  // No celular o botão fica embaixo: ao mudar de etapa, os números voltam para a tela.
  const stage = recording ? "rec" : saved ? "saved" : sent ? "sent" : "idle";
  const lastStage = useRef(stage);
  useEffect(() => {
    if (lastStage.current === stage) return;
    lastStage.current = stage;
    top.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [stage]);

  const keepAwake = useCallback(async () => {
    if (!("wakeLock" in navigator)) { setAwake(false); return; }
    try { lock.current = await navigator.wakeLock.request("screen"); setAwake(true); } catch { setAwake(false); }
  }, []);

  useEffect(() => {
    if (!recording) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const visible = () => { if (document.visibilityState === "visible") void keepAwake(); };
    const leave = (e: BeforeUnloadEvent) => e.preventDefault();
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("beforeunload", leave);
    return () => { clearInterval(tick); document.removeEventListener("visibilitychange", visible); window.removeEventListener("beforeunload", leave); };
  }, [recording, keepAwake]);
  // Sair da tela encerra a leitura do GPS. O que foi medido fica guardado para enviar depois.
  useEffect(() => () => {
    if (live.current) navigator.geolocation.clearWatch(live.current.watch);
    void lock.current?.release().catch(() => undefined);
  }, []);

  const start = () => {
    setError(null); setSent(null); setFailure(null);
    if (!("geolocation" in navigator)) { setError("Este navegador não informa a localização."); return; }
    const t0 = nowMs();
    const run = { watch: 0, state: newTrip(), key: crypto.randomUUID(), startedAt: t0, storedAt: 0 };
    live.current = run;
    setStartedAt(t0); setNow(t0); setAccuracy(null); setTrip(run.state);
    run.watch = navigator.geolocation.watchPosition((pos) => {
      if (live.current !== run) return;
      const next = addFix(run.state, { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy, at: pos.timestamp });
      run.state = next;
      setAccuracy(pos.coords.accuracy); setTrip(next); setError(null);
      const at = Date.now();
      if (next.meters > 0 && at - run.storedAt > 4000) { run.storedAt = at; store({ key: run.key, startedAt: run.startedAt, endedAt: at, meters: next.meters }); }
    }, (e) => {
      if (live.current !== run) return;
      if (e.code === e.PERMISSION_DENIED) { finish(true); setError(PERMISSION); }
      else setError("Sem sinal de GPS no momento. Continuamos tentando.");
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 });
    void keepAwake();
  };

  const finish = (silent = false) => {
    const run = live.current;
    if (!run) return;
    navigator.geolocation.clearWatch(run.watch);
    live.current = null;
    void lock.current?.release().catch(() => undefined);
    setTrip(null);
    if (tripKm(run.state) >= 0.1) store({ key: run.key, startedAt: run.startedAt, endedAt: Math.max(Date.now(), run.startedAt + 1000), meters: run.state.meters });
    else { store(null); if (!silent) setError("Nenhum deslocamento foi medido. Confira se o GPS está ligado e com boa precisão."); }
  };

  const send = async () => {
    if (!saved) return;
    setSending(true); setFailure(null);
    const km = tripKm(saved);
    try {
      const r = await save({ key: saved.key, km, startedAt: saved.startedAt, endedAt: saved.endedAt });
      if (r.ok) { setSent({ addedKm: r.addedKm, km: r.km, tripKm: km }); store(null); }
      else setFailure(r);
    } catch (e) { setFailure({ error: sessionMessage(e) ?? "Sem conexão. A viagem está guardada neste aparelho: tente de novo quando a internet voltar.", final: false }); }
    setSending(false);
  };

  if (recording) {
    return (
      <div ref={top} className="scroll-mt-24">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#2ec4b6]"><span className="size-2.5 animate-signal rounded-full bg-[#2ec4b6]" aria-hidden /> Medindo a viagem</div>
        <div className="mt-5 flex flex-wrap items-end gap-x-10 gap-y-4">
          <div><div className="num text-[64px] leading-[0.9] font-semibold tracking-[-0.04em] sm:text-[84px]" data-testid="trip-km">{kmText(tripKm(trip))}</div><div className="mt-2 text-sm text-white/60">km rodados</div></div>
          <div><div className="num text-3xl font-semibold">{formatDuration(now - startedAt)}</div><div className="mt-2 text-sm text-white/60">de viagem</div></div>
        </div>
        <p className="mt-6 flex items-center gap-2 text-sm text-white/70"><Satellite className="size-4 shrink-0" aria-hidden /> {accuracy == null ? "Procurando o sinal de GPS…" : accuracy > 50 ? `Sinal fraco (${Math.round(accuracy)} m). Esperando melhorar para somar.` : `Sinal bom, precisão de ${Math.round(accuracy)} m`}</p>
        <p className="mt-1.5 text-sm text-white/70">{awake === false ? "Seu navegador não deixa manter a tela ligada. Ajuste o bloqueio automático do celular antes de sair." : "Deixe esta tela aberta e ligada. Com a tela apagada, a medição para."}</p>
        {trip.gaps > 0 && <p className="mt-1.5 text-sm text-white/70">O sinal falhou {trip.gaps} {trip.gaps === 1 ? "vez" : "vezes"}. Nesse trecho contamos a linha reta, então o total pode ficar menor que o real.</p>}
        {error && <p role="alert" className="mt-3 rounded-[14px] bg-white/10 px-4 py-3 text-sm">{error}</p>}
        <Button type="button" variant="accent" className="mt-7 w-full sm:w-auto sm:px-8" onClick={() => finish()}><Square className="size-4 fill-current" aria-hidden /> Encerrar viagem</Button>
      </div>
    );
  }

  if (saved) {
    return (
      <div ref={top} className="scroll-mt-24">
        <p className="text-sm font-semibold text-[#7cc4f5]">Viagem pronta para registrar</p>
        <div className="mt-4 flex flex-wrap items-end gap-x-10 gap-y-3">
          <div><div className="num text-[56px] leading-[0.9] font-semibold tracking-[-0.04em]" data-testid="trip-km">{kmText(tripKm(saved))}</div><div className="mt-2 text-sm text-white/60">km rodados</div></div>
          <div><div className="num text-2xl font-semibold">{formatDuration(saved.endedAt - saved.startedAt)}</div><div className="mt-2 text-sm text-white/60">de viagem</div></div>
        </div>
        <p className="mt-5 max-w-lg text-sm text-white/70">Ao registrar, enviamos só a distância e os horários. Seu trajeto não sai do aparelho.</p>
        {failure && <p role="alert" className="mt-4 rounded-[14px] bg-white/10 px-4 py-3 text-sm"><ErrorText message={failure.error} /></p>}
        <div className="mt-6 flex flex-wrap gap-2">
          {!failure?.final && <Button type="button" variant="accent" disabled={sending} onClick={send}>{sending ? <><Loader2 className="size-4 animate-spin" aria-hidden /> Registrando…</> : "Registrar no veículo"}</Button>}
          <ConfirmForm night disabled={sending} action={async () => { store(null); setFailure(null); return undefined; }} label="Descartar" question="Descartar esta viagem? A distância medida é apagada deste aparelho." confirm="Descartar viagem" />
        </div>
      </div>
    );
  }

  return (
    <div ref={top} className="scroll-mt-24">
      {sent && (
        <div role="status" className="mb-6 flex animate-fade-up gap-3 rounded-[16px] bg-white/10 p-4">
          <CircleCheck className="mt-0.5 size-5 shrink-0 text-[#2ec4b6]" aria-hidden />
          <p className="text-sm">Viagem de {kmText(sent.tripKm)} km registrada. O veículo está com <b className="num">{formatKm(sent.km)}</b>.{sent.addedKm < Math.floor(sent.tripKm) ? " Parte da distância já tinha sido somada por outra leitura." : " A fração de km entra na próxima viagem."}</p>
        </div>
      )}
      <h2 className="text-[26px] leading-tight font-extrabold tracking-[-0.02em]">Medir uma viagem</h2>
      <p className="mt-2 max-w-lg text-[15px] text-white/70">O celular mede a distância pelo GPS e soma na quilometragem do veículo. A tela precisa ficar ligada durante o trajeto: use um suporte e não mexa no celular dirigindo.</p>
      {error && <div className="mt-4 max-w-lg"><Notice tone="warn">{error}</Notice></div>}
      <Button type="button" variant="accent" className="mt-6 w-full sm:w-auto sm:px-8" onClick={start}><Navigation className="size-4" aria-hidden /> Iniciar viagem</Button>
    </div>
  );
}
