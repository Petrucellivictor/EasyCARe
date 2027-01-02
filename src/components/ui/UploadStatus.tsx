"use client";
import { CircleAlert, CircleCheck, RotateCcw, X } from "lucide-react";
import { ErrorText } from "./form";
import { buttonClass } from "./primitives";
import type { UploadState } from "./useKeepAction";

const mb = (n: number) => (n / 1024 / 1024).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Progresso dos arquivos grandes e, se algo falhar, o motivo de cada um com o botão de nova tentativa. */
export function UploadStatus({ upload: u }: { upload: UploadState }) {
  if (!u.busy && !u.error) return null;
  const total = u.items.reduce((n, i) => n + i.size, 0);
  const sent = u.items.reduce((n, i) => n + i.sent, 0);
  const pct = total ? Math.floor((sent / total) * 100) : 0;
  return (
    <div className={`rounded-[10px] p-4 text-sm ring-1 ring-inset ${u.busy ? "bg-brand-50 ring-slate-200" : "bg-red-50 text-red-900 ring-red-200"}`}>
      {u.busy ? (
        <>
          <div className="flex items-center justify-between gap-3">
            <p className="font-semibold">Enviando {u.items.length === 1 ? "o arquivo" : "os arquivos"}</p>
            <button type="button" onClick={u.cancel} className={buttonClass("ghost", "-my-2")}><X className="size-4" aria-hidden /> Cancelar</button>
          </div>
          <div role="progressbar" aria-label="Envio dos arquivos" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200">
            <div className="h-full rounded-full bg-brand-600 transition-[width]" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1.5 text-[13px] text-slate-600"><span className="num">{mb(sent)}</span> de <span className="num">{mb(total)} MB</span>. Mantenha esta página aberta.</p>
        </>
      ) : <p role="alert"><ErrorText message={u.error ?? ""} /></p>}
      {u.items.length > 0 && (
        <ul className="mt-2 space-y-1">
          {u.items.map((i, k) => (
            <li key={k} className="flex items-start gap-2 text-[13px]">
              {i.error ? <CircleAlert className="mt-px size-4 shrink-0" aria-hidden /> : i.sent >= i.size ? <CircleCheck className="mt-px size-4 shrink-0 text-status-ok" aria-hidden /> : <span className="mt-px size-4 shrink-0" />}
              <span className="min-w-0 flex-1 break-words">{i.name}{i.error && <>: {i.error}</>}</span>
              {!i.error && <span className="num shrink-0">{i.sent >= i.size ? "Enviado" : `${Math.floor((i.sent / i.size) * 100)}%`}</span>}
            </li>
          ))}
        </ul>
      )}
      {!u.busy && <button type="button" onClick={u.retry} className={buttonClass("secondary", "mt-3")}><RotateCcw className="size-4" aria-hidden /> Tentar de novo</button>}
    </div>
  );
}
