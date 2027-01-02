"use client";
import { ErrorText, FieldErrors } from "@/components/ui/form";
import { sessionMessage } from "@/lib/session-ended";
import { useContext, useEffect, useId, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { loadSlots } from "@/app/app/agendamentos/actions";
import { addDaysIso, groupSlotsByDay, todayWeekday, type Slot } from "@/lib/workshop-hours";
import { buttonClass } from "@/components/ui/primitives";

const SPAN = 14;
const DOW = new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: "UTC" });
const FULL = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const dow = (d: string) => DOW.format(new Date(`${d}T12:00:00Z`)).replace(".", "");

/** Dia e horário com vaga, calculados no banco. O horário escolhido vai no campo `slot`. */
export function SlotPicker({ workshopId, today, services }: { workshopId: string; today: string; services: string[] }) {
  const [from, setFrom] = useState(today);
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [result, setResult] = useState<{ key: string; slots?: Slot[]; error?: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = `${from}|${[...services].sort().join(",")}|${attempt}`;

  useEffect(() => {
    let alive = true;
    void loadSlots(workshopId, from, services).catch((e: unknown) => ({ error: sessionMessage(e) ?? "Sem conexão. Tente de novo.", slots: undefined })).then((r) => { if (alive) setResult({ key, ...r }); });
    return () => { alive = false; };
    // `key` resume a data de início e os serviços escolhidos
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workshopId, key]);

  const loading = result?.key !== key;
  const slots = !loading ? result?.slots ?? [] : [];
  const byDay = groupSlotsByDay(slots);
  const days = Array.from({ length: SPAN }, (_, i) => addDaysIso(from, i));
  const chosenDay = day && byDay.has(day) ? day : [...byDay.keys()][0] ?? null;
  const times = chosenDay ? byDay.get(chosenDay) ?? [] : [];
  const valid = slot && times.some((t) => t.starts_at === slot) ? slot : null;
  const refused = useContext(FieldErrors).slot;
  const problem = refused && !valid ? refused : null;
  const errorId = useId();
  const move = (n: number) => { setFrom((f) => { const next = addDaysIso(f, n); return next < today ? today : next; }); setDay(null); setSlot(null); };

  return (
    <fieldset className="min-w-0" data-weekday={todayWeekday()}>
      <legend className="mb-1.5 text-[15px] font-semibold text-slate-800">Dia e horário <span className="text-accent-600" aria-hidden>*</span></legend>
      <input type="hidden" name="slot" value={valid ?? ""} />
      <div className="mb-2 flex items-center gap-2">
        <button type="button" onClick={() => move(-SPAN)} disabled={from <= today} aria-label="Datas anteriores" className="grid size-11 shrink-0 place-items-center rounded-[10px] ring-1 ring-slate-200 ring-inset hover:bg-slate-50 disabled:opacity-40"><ChevronLeft className="size-5" /></button>
        <div className="flex min-w-0 flex-1 snap-x gap-1.5 overflow-x-auto py-1" role="group" aria-label="Escolha o dia">
          {days.map((d) => {
            const n = byDay.get(d)?.length ?? 0;
            const on = d === chosenDay;
            return (
              <button key={d} type="button" disabled={loading || n === 0} aria-pressed={on} aria-label={`${dow(d)} ${Number(d.slice(8))}, ${FULL.format(new Date(`${d}T12:00:00Z`))}${loading ? "" : n ? `, ${n} horários` : ", sem horário"}`}
                onClick={() => { setDay(d); setSlot(null); }}
                className={`flex min-h-14 w-12 shrink-0 snap-start flex-col items-center justify-center rounded-[10px] text-[13px] ring-1 transition-colors ring-inset ${on ? "bg-brand-600 text-white ring-brand-600" : n ? "bg-panel ring-slate-200 hover:ring-brand-500" : "text-slate-400 ring-transparent"}`}>
                <span>{dow(d)}</span>{" "}<span className="num text-base font-semibold">{Number(d.slice(8))}</span>
              </button>
            );
          })}
        </div>
        <button type="button" onClick={() => move(SPAN)} aria-label="Próximas datas" className="grid size-11 shrink-0 place-items-center rounded-[10px] ring-1 ring-slate-200 ring-inset hover:bg-slate-50"><ChevronRight className="size-5" /></button>
      </div>
      <div aria-live="polite" className="min-h-24" data-invalid={problem ? true : undefined}>
        {loading ? <p className="flex items-center gap-2 py-3 text-[15px] text-slate-600"><Loader2 className="size-4 animate-spin" aria-hidden /> Buscando horários…</p>
          : result?.error ? <div className="text-[15px]"><p className="mb-2 text-status-overdue-ink"><ErrorText message={result.error} /></p><button type="button" className={buttonClass("secondary")} onClick={() => setAttempt((a) => a + 1)}>Tentar de novo</button></div>
          : !chosenDay ? <p className="py-2 text-[15px] text-slate-600">Sem horário livre nestas duas semanas para os serviços escolhidos. Veja as próximas datas.</p> : (
            <>
              <p className="mb-2 text-[13px] text-slate-600 first-letter:uppercase">{FULL.format(new Date(`${chosenDay}T12:00:00Z`))}</p>
              <div role="group" aria-label="Escolha o horário" aria-describedby={problem ? errorId : undefined} className="grid grid-cols-4 gap-1.5">
                {times.map((t) => (
                  <button key={t.starts_at} type="button" aria-pressed={valid === t.starts_at} onClick={() => setSlot(t.starts_at)}
                    className={`num min-h-11 rounded-[10px] text-[15px] font-semibold ring-1 transition-colors ring-inset ${problem ? "focus:outline-2 focus:outline-offset-2 focus:outline-brand-500" : ""} ${valid === t.starts_at ? "bg-accent-500 text-brand-950 ring-accent-500" : "ring-slate-200 hover:ring-brand-500"}`}>{t.time}</button>
                ))}
              </div>
            </>
          )}
      </div>
      {problem && <p id={errorId} role="alert" className="mt-1.5 text-[13px] text-status-overdue-ink">{problem}</p>}
    </fieldset>
  );
}
