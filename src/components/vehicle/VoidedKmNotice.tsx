"use client";
import { useEffect, useId, useRef, useState } from "react";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input } from "@/components/ui/form";
import { Card, Notice } from "@/components/ui/primitives";
import type { VehicleType } from "@/lib/types";
import { formatUsage, isWatercraft, usageCopy } from "@/lib/usage";

type State = { error?: string; ok?: string } | undefined;
type Act = (s: State, f: FormData) => Promise<State>;
export interface VoidedKmSignal { km: number; previousKm: number | null; record: string }

/**
 * A km atual ainda é a de um registro anulado. O sinal vem do servidor a cada carga, então não se perde com a página.
 * Fica sempre montado: o aviso some quando a km é corrigida, e a confirmação aparece no lugar dele.
 */
export function VoidedKmNotice({ signal, type, canCorrect, correct, confirm }: { signal: VoidedKmSignal | null; type: VehicleType; canCorrect: boolean; correct: Act; confirm: Act }) {
  const id = useId();
  const copy = usageCopy(type);
  const hours = isWatercraft(type);
  const box = useRef<HTMLElement>(null);
  const shown = useRef(signal !== null);
  const [done, setDone] = useState<string | null>(null);
  const has = signal !== null;
  // Quem acabou de anular está no meio do histórico: leva até o aviso, que fica no topo.
  useEffect(() => {
    if (has && !shown.current) box.current?.focus();
    shown.current = has;
  }, [has]);
  const keep = (act: Act): Act => async (s, f) => {
    const r = await act(s, f);
    setDone(r?.ok ?? null);
    return r;
  };

  if (!signal) return done ? <div className="mb-4"><Notice tone="success">{done}</Notice></div> : null;
  return (
    <section ref={box} tabIndex={-1} aria-labelledby={`${id}-t`} className="mb-4 scroll-mt-24 rounded-xl">
      <Card className="border-l-4 border-l-status-soon p-5">
        <h2 id={`${id}-t`} className="font-bold">{hours ? "As horas de motor atuais" : "A quilometragem atual"} (<span className="num">{formatUsage(signal.km, type)}</span>) {hours ? "vieram" : "veio"} deste registro</h2>
        <p className="mt-1 text-sm text-slate-600">{signal.record}. Ele foi anulado, mas {hours ? "as horas continuam" : "a quilometragem continua"} valendo para as previsões.</p>
        {canCorrect ? (
          <>
            <ActionForm action={keep(correct)} submitLabel={copy.correct} pendingText="Recalculando…" className="mt-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field name="km" label={copy.right} htmlFor={`${id}-km`} required
                  hint={signal.previousKm != null ? "Sugestão: a que valia antes do registro. Confira no painel do veículo." : "Veja o número no painel do veículo."}>
                  <Input id={`${id}-km`} name="km" inputMode="numeric" required className="num" defaultValue={signal.previousKm?.toLocaleString("pt-BR") ?? ""} />
                </Field>
                <Field name="reason" label="Motivo" htmlFor={`${id}-reason`} required hint="Fica guardado no histórico de leituras.">
                  <Input id={`${id}-reason`} name="reason" required minLength={5} maxLength={300} placeholder="Ex.: digitei um zero a mais" />
                </Field>
              </div>
            </ActionForm>
            <ActionForm action={keep(confirm)} submitLabel={hours ? "As horas atuais estão certas" : "A quilometragem atual está certa"} variant="secondary" pendingText="Confirmando…" className="mt-3">
              <input type="hidden" name="km" value={signal.km} />
              <input type="hidden" name="note" value="Conferida depois de anular um registro" />
            </ActionForm>
          </>
        ) : <p className="mt-3 text-sm font-semibold">Se o número estiver errado, chame o gestor da conta: só ele pode corrigir {copy.the}.</p>}
      </Card>
    </section>
  );
}
