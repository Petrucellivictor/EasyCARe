"use client";
import { useState, useTransition } from "react";
import { EyeOff, ExternalLink, Loader2, LockKeyhole } from "lucide-react";
import { FormError } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/primitives";
import { orSessionError } from "@/lib/session-ended";
import { openVerification, type SensitiveData as Data } from "@/app/admin/classificados/actions";

/** RENAVAM, chassi (ou número do casco) e documento só aparecem a pedido; cada abertura é auditada. */
export function SensitiveData({ id, watercraft }: { id: string; watercraft: boolean }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!data) {
    return (
      <div className="space-y-3">
        <button type="button" disabled={pending} className={buttonClass("secondary")} onClick={() => start(async () => {
          setError(null);
          const r = await orSessionError(openVerification(id));
          if ("data" in r && r.data) setData(r.data); else setError(r.error ?? "Não foi possível abrir.");
        })}>{pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <LockKeyhole className="size-4" aria-hidden />} {watercraft ? "Abrir título e número do casco" : "Abrir RENAVAM, chassi e documento"}</button>
        <p className="text-[13px] text-slate-600">A consulta fica registrada na auditoria com o seu nome.</p>
        <FormError message={error} />
      </div>
    );
  }
  return (
    <div className="animate-fade-up rounded-[10px] bg-slate-50 p-4">
      <dl className="grid gap-4 sm:grid-cols-2">
        {!watercraft && <div><dt className="text-[13px] text-slate-600">RENAVAM</dt><dd className="num mt-0.5 text-lg font-semibold">{data.renavam}</dd></div>}
        <div><dt className="text-[13px] text-slate-600">{watercraft ? "Número do casco" : "Chassi"}</dt><dd className="num mt-0.5 text-lg font-semibold break-all">{data.chassis || "Não informado"}</dd></div>
      </dl>
      <div className="mt-4 flex flex-wrap gap-2">
        {data.documentUrl ? <a href={data.documentUrl} target="_blank" rel="noopener noreferrer" className={buttonClass("primary")}><ExternalLink className="size-4" aria-hidden /> Abrir documento</a> : <p className="self-center text-sm text-status-overdue-ink">Documento não encontrado.</p>}
        <button type="button" onClick={() => setData(null)} className={buttonClass("ghost")}><EyeOff className="size-4" aria-hidden /> Esconder</button>
      </div>
      <p className="mt-3 text-[13px] text-slate-600">O link do documento vale 5 minutos.</p>
    </div>
  );
}
