import { Eye, Link2 } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import { ConfirmForm } from "@/components/ui/ConfirmForm";
import { ShareCreateForm } from "./ShareCreateForm";
import { createShareLink, revokeShareLink } from "@/app/app/veiculos/compartilhar-actions";
import { shareLinkState } from "@/lib/share";
import { formatDate, formatDateTime, plural } from "@/lib/format";

export interface ShareLinkRow {
  id: string; label: string | null; include_costs: boolean; show_plate: boolean;
  expires_at: string; revoked_at: string | null; created_at: string; view_count: number; last_viewed_at: string | null;
}

const STATE_UI = {
  active: { label: "Ativo", cls: "bg-accent-50 text-accent-700 dark:bg-accent-500/15" },
  expired: { label: "Expirado", cls: "bg-slate-100 text-slate-600" },
  revoked: { label: "Revogado", cls: "bg-slate-100 text-slate-600" },
} as const;

/** Histórico para venda: links com validade que mostram as manutenções a um comprador. */
export function SharePanel({ vehicleId, links, manage, plate }: { plate: boolean; vehicleId: string; links: ShareLinkRow[]; manage: boolean }) {
  return (
    <Card className="mb-5 p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-[10px] bg-brand-600 text-[#7cc4f5]"><Link2 className="size-5" /></span>
        <div>
          <h2 className="font-bold">Histórico para venda</h2>
          <p className="text-sm text-slate-600">Gere um link para o comprador ver as manutenções do veículo, sem precisar de conta. Documentos, anexos, chassi e dados pessoais nunca aparecem.</p>
        </div>
      </div>
      {manage && (
        <details className="group mt-4">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center rounded-[10px] bg-brand-600 px-4 text-sm font-bold text-white transition hover:brightness-110 group-open:mb-4">Criar link</summary>
          <ShareCreateForm action={createShareLink.bind(null, vehicleId)} plate={plate} />
        </details>
      )}
      {links.length > 0 && (
        <ul className="mt-4 divide-y divide-slate-100 border-t border-slate-100">
          {links.map((l) => {
            const st = shareLinkState(l);
            return (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{l.label ?? "Link sem nome"}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATE_UI[st].cls}`}>{STATE_UI[st].label}</span>
                  </div>
                  <p className="text-[13px] text-slate-500">
                    Criado em <span className="num">{formatDate(l.created_at)}</span> · {st === "revoked" ? <>revogado em <span className="num">{formatDate(l.revoked_at)}</span></> : <>{st === "active" ? "vale até" : "expirou em"} <span className="num">{formatDate(l.expires_at)}</span></>}
                    {" · "}{l.include_costs ? "com valores" : "sem valores"}{plate && ` · placa ${l.show_plate ? "completa" : "parcial"}`}
                  </p>
                  <p className="mt-0.5 inline-flex items-center gap-1 text-[13px] text-slate-500"><Eye className="size-3.5" aria-hidden /> <span className="num">{l.view_count}</span> {plural(l.view_count, "visualização", "visualizações")}{l.last_viewed_at ? <>, última em <span className="num">{formatDateTime(l.last_viewed_at)}</span></> : ""}</p>
                </div>
                {manage && st === "active" && <ConfirmForm action={revokeShareLink.bind(null, vehicleId, l.id)} variant="secondary" label="Revogar" question="Revogar este link? Quem tiver o endereço deixa de ver o histórico." confirm="Revogar link" />}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
