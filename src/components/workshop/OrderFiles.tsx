import { FileText } from "lucide-react";
import { ORDER_FILE_KINDS, ORDER_FILE_LABEL, type OrderFileKind } from "@/lib/walk-in";
import type { ReactNode } from "react";

export interface OrderFileView { id: string; kind: OrderFileKind; name: string; mime_type: string; note: string | null; href: string; /** Endereço da miniatura. Sem ele, mostra o nome. */ thumb?: string; hidden?: boolean; actions?: ReactNode }

/** Arquivos da OS, separados por momento. O clique abre o original em outra aba. */
export function OrderFiles({ files }: { files: OrderFileView[] }) {
  return (
    <div className="space-y-4">
      {ORDER_FILE_KINDS.filter((k) => files.some((f) => f.kind === k)).map((k) => (
        <section key={k} aria-label={ORDER_FILE_LABEL[k]}>
          <h3 className="mb-2 text-[17px] font-bold">{ORDER_FILE_LABEL[k]}</h3>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {files.filter((f) => f.kind === k).map((f) => (
              <li key={f.id} className="min-w-0 text-[13px]">
                <a href={f.href} target="_blank" rel="noreferrer" className="block rounded-[10px]" aria-label={`Abrir ${f.note ?? f.name}`}>
                  <span className="grid aspect-4/3 place-items-center overflow-hidden rounded-[10px] bg-slate-100 text-slate-600 ring-1 ring-slate-200">
                    {/* eslint-disable-next-line @next/next/no-img-element -- rota que confere o acesso e assina a URL */}
                    {f.thumb ? <img src={f.thumb} alt="" loading="lazy" className="size-full object-cover" /> : <FileText className="size-8" aria-hidden />}
                  </span>
                  <span className="mt-1 block truncate font-medium text-ink">{f.note ?? f.name}</span>
                </a>
                {f.hidden && <p className="text-slate-600">Só a oficina vê</p>}
                {f.actions}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
