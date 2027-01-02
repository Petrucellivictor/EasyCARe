import { Trash2 } from "lucide-react";
import { APPROVAL_LABEL } from "@/lib/labels";
import { formatBRL, itemTotalCents } from "@/lib/format";
import type { ItemApprovalStatus, ServiceOrderItem } from "@/lib/types";
import { removeSoItem } from "@/app/app/oficina/actions";
import { ConfirmForm } from "@/components/ui/ConfirmForm";

const TONE: Record<ItemApprovalStatus, { dot: string; text: string }> = {
  pending: { dot: "bg-status-soon", text: "text-status-soon-ink" },
  approved: { dot: "bg-status-ok", text: "text-status-ok-ink" },
  rejected: { dot: "bg-slate-400", text: "text-slate-600" },
};
const TH = "pb-2 text-[13px] font-semibold text-slate-600";

/** Soma do orçamento por situação. O desconto só vale sobre o que foi aprovado. */
export function quoteTotals(items: ServiceOrderItem[], discountCents: number) {
  const sum = (s: ItemApprovalStatus) => items.filter((i) => i.approval_status === s).reduce((t, i) => t + itemTotalCents(i), 0);
  const approved = sum("approved");
  return { approved, pending: sum("pending"), discount: Math.min(discountCents, approved), total: Math.max(0, approved - discountCents) };
}

/**
 * Itens do orçamento. `editable`: oficina pode remover itens pendentes.
 * `selectable`: cliente marca itens pendentes para aprovar (o formulário fica no componente pai).
 */
export function SoItemsTable({ items, discountCents, soId, editable, selectable, planNames }: {
  items: ServiceOrderItem[]; discountCents: number; soId: string; editable?: boolean; selectable?: boolean; /** Nome de cada item do plano: cliente e oficina veem o que o serviço reinicia. */ planNames: Record<string, string>;
}) {
  if (items.length === 0) return <p className="text-[15px] text-slate-600">Nenhum item no orçamento ainda.</p>;
  const { approved, pending, discount, total } = quoteTotals(items, discountCents);
  return (
    <div>
      <table className="w-full text-[15px] max-sm:block">
        <thead className="text-left max-sm:hidden">
          <tr className="border-b border-slate-200">
            {selectable && <th className="w-12"><span className="sr-only">Aprovar</span></th>}
            <th className={`${TH} pr-3`}>Item</th><th className={`${TH} pr-3 text-right`}>Qtd.</th><th className={`${TH} pr-3 text-right`}>Unitário</th>
            <th className={`${TH} text-right`}>Total</th>{editable && <th className="w-12"><span className="sr-only">Remover</span></th>}
          </tr>
        </thead>
        {/* No celular cada item é uma linha: nome e total em cima, quantidade e preço embaixo. */}
        <tbody className="divide-y divide-slate-200 max-sm:block">
          {items.map((i) => {
            const off = i.approval_status === "rejected";
            return (
              <tr key={i.id} className={`align-top max-sm:relative max-sm:grid max-sm:grid-cols-[auto_minmax(0,1fr)_auto] max-sm:gap-x-1 max-sm:py-3 ${selectable && i.approval_status === "pending" ? "max-sm:pl-12" : ""}`}>
                {selectable && (
                  <td className={i.approval_status === "pending" ? "py-1 max-sm:absolute max-sm:top-1 max-sm:left-0 max-sm:p-0" : "max-sm:hidden"}>
                    {i.approval_status === "pending" && (
                      <label className="grid size-11 cursor-pointer place-items-center"><input type="checkbox" name="approved" value={i.id} defaultChecked aria-label={`Aprovar ${i.description}`} className="size-5" /></label>
                    )}
                  </td>
                )}
                <td className="py-3 pr-3 max-sm:col-span-2 max-sm:p-0">
                  <div className={`font-semibold ${off ? "text-slate-600 line-through decoration-slate-400" : ""}`}>{i.description}</div>
                  <div className={`flex items-center gap-1.5 text-[13px] font-medium ${TONE[i.approval_status].text}`}><span aria-hidden className={`size-2 shrink-0 rounded-full ${TONE[i.approval_status].dot}`} />{APPROVAL_LABEL[i.approval_status]}</div>
                  <div className="text-[13px] text-slate-600">
                    {i.kind === "part" ? "Peça" : "Serviço"}{i.part_brand && `, ${i.part_brand}`}{i.part_reference && `, ref. ${i.part_reference}`}{i.is_additional && ", adicional"}
                  </div>
                  {i.catalog_id && !off && <div className="text-[13px] text-slate-600">Conta como: {planNames[i.catalog_id] ?? "item"} no plano</div>}
                </td>
                <td className="num py-3 pr-3 text-right max-sm:col-start-1 max-sm:row-start-2 max-sm:p-0 max-sm:pt-1 max-sm:text-slate-600"><span className="sr-only sm:hidden">Quantidade </span>{Number(i.quantity).toLocaleString("pt-BR")}<span className="sm:hidden"> ×</span></td>
                <td className="num py-3 pr-3 text-right whitespace-nowrap max-sm:col-start-2 max-sm:row-start-2 max-sm:p-0 max-sm:pt-1 max-sm:text-left max-sm:text-slate-600"><span className="sr-only sm:hidden">Unitário </span>{formatBRL(i.unit_price_cents)}</td>
                <td className={`num py-3 text-right font-semibold whitespace-nowrap max-sm:col-start-3 max-sm:row-start-1 max-sm:p-0 ${off ? "text-slate-600 line-through decoration-slate-400" : ""}`}><span className="sr-only sm:hidden">Total </span>{formatBRL(itemTotalCents(i))}</td>
                {editable && (
                  <td className="py-0.5 text-right max-sm:col-start-3 max-sm:row-start-2 max-sm:-mb-2 max-sm:justify-self-end max-sm:p-0 max-sm:has-[form]:col-span-full max-sm:has-[form]:row-start-3 max-sm:has-[form]:mb-0 max-sm:has-[form]:justify-self-start max-sm:has-[form]:pt-2 has-[form]:text-left sm:has-[form]:min-w-56 sm:has-[form]:pl-3">
                    {i.approval_status === "pending" && (
                      <ConfirmForm action={removeSoItem} fields={{ id: soId, item_id: i.id }} ariaLabel={`Remover ${i.description}`} label={<Trash2 className="size-4" aria-hidden />}
                        openerClassName="inline-grid size-11 place-items-center rounded-[10px] text-slate-600 hover:bg-red-50 hover:text-red-700 sm:-mr-2" question="Remover este item do orçamento?" confirm="Remover item" />
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-1 mt-1 border-t-2 border-slate-300 pt-3 text-[15px] sm:ml-auto sm:max-w-sm">
        {pending > 0 && <><dt className="text-slate-600">Aguardando aprovação</dt><dd className="num text-right font-semibold text-status-soon-ink">{formatBRL(pending)}</dd></>}
        {discountCents > 0 && <><dt className="text-slate-600">Aprovado</dt><dd className="num text-right">{formatBRL(approved)}</dd><dt className="text-slate-600">Desconto</dt><dd className="num text-right">− {formatBRL(discount)}</dd></>}
        <dt className="self-end text-base font-semibold">Total aprovado</dt><dd className="num text-right text-[26px] leading-tight font-bold">{formatBRL(total)}</dd>
      </dl>
    </div>
  );
}
