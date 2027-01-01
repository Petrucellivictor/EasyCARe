import { Trash2 } from "lucide-react";
import { APPROVAL_LABEL } from "@/lib/labels";
import { formatBRL, itemTotalCents } from "@/lib/format";
import type { ItemApprovalStatus, ServiceOrderItem } from "@/lib/types";
import { removeSoItem } from "@/app/app/oficina/actions";
import { ConfirmForm } from "@/components/ui/ConfirmForm";

const BADGE: Record<ItemApprovalStatus, string> = {
  pending: "bg-amber-50 text-amber-800 ring-amber-200",
  approved: "bg-green-50 text-green-800 ring-green-200",
  rejected: "bg-slate-100 text-slate-500 ring-slate-200 line-through decoration-slate-400",
};

const CELL = "py-2.5 pr-2 max-sm:flex max-sm:items-center max-sm:justify-between max-sm:gap-3 max-sm:px-0 max-sm:py-1";
const FieldName = ({ children }: { children: string }) => <span className="font-sans font-normal text-slate-500 sm:hidden">{children}</span>;

/**
 * Itens do orçamento. `editable`: oficina pode remover itens pendentes.
 * `selectable`: cliente marca itens pendentes para aprovar (o formulário fica no componente pai).
 */
export function SoItemsTable({ items, discountCents, soId, editable, selectable, planNames }: {
  items: ServiceOrderItem[]; discountCents: number; soId: string; editable?: boolean; selectable?: boolean; /** Nome de cada item do plano: cliente e oficina veem o que o serviço reinicia. */ planNames: Record<string, string>;
}) {
  if (items.length === 0) return <p className="text-sm text-slate-500">Nenhum item no orçamento ainda.</p>;
  const sum = (s: ItemApprovalStatus) => items.filter((i) => i.approval_status === s).reduce((t, i) => t + itemTotalCents(i), 0);
  const approved = sum("approved");
  const pending = sum("pending");
  return (
    <div className="sm:overflow-x-auto">
      <table className="w-full text-sm max-sm:block">
        <thead className="text-left text-xs uppercase tracking-wide text-slate-500 max-sm:hidden">
          <tr>
            {selectable && <th className="w-12 py-2"><span className="sr-only">Aprovar</span></th>}
            <th className="py-2 pr-2">Item</th><th className="py-2 pr-2 text-right">Qtd.</th><th className="py-2 pr-2 text-right">Unitário</th>
            <th className="py-2 pr-2 text-right">Total</th><th className="py-2 pr-2">Situação</th>{editable && <th className="w-10" />}
          </tr>
        </thead>
        {/* No celular cada item vira um cartão, com o nome do campo ao lado do valor. */}
        <tbody className="max-sm:block max-sm:space-y-3 sm:divide-y sm:divide-slate-200">
          {items.map((i) => (
            <tr key={i.id} className="align-top max-sm:relative max-sm:block max-sm:rounded-[14px] max-sm:p-3 max-sm:ring-1 max-sm:ring-slate-200">
              {selectable && (
                <td className={i.approval_status === "pending" ? "max-sm:absolute max-sm:top-1 max-sm:left-1" : "max-sm:hidden"}>
                  {i.approval_status === "pending" && (
                    <label className="grid size-11 cursor-pointer place-items-center"><input type="checkbox" name="approved" value={i.id} defaultChecked aria-label={`Aprovar ${i.description}`} className="size-5" /></label>
                  )}
                </td>
              )}
              <td className={`py-2.5 pr-2 max-sm:block max-sm:min-h-9 max-sm:p-0 max-sm:pb-2 ${selectable && i.approval_status === "pending" ? "max-sm:pl-10" : ""} ${editable ? "max-sm:pr-10" : ""}`}>
                <div className="font-medium">{i.description}</div>
                <div className="text-xs text-slate-500">
                  {i.kind === "part" ? "Peça" : "Serviço"}{i.part_brand && ` · ${i.part_brand}`}{i.part_reference && ` · ref. ${i.part_reference}`}
                  {i.is_additional && <span className="ml-1 rounded bg-orange-50 px-1 text-accent-700">adicional</span>}
                </div>
                {i.catalog_id && i.approval_status !== "rejected" && <div className="text-xs text-slate-500">Conta como: {planNames[i.catalog_id] ?? "item"} no plano</div>}
              </td>
              <td className={`num text-right ${CELL}`}><FieldName>Quantidade</FieldName>{Number(i.quantity).toLocaleString("pt-BR")}</td>
              <td className={`num text-right whitespace-nowrap ${CELL}`}><FieldName>Unitário</FieldName>{formatBRL(i.unit_price_cents)}</td>
              <td className={`num text-right font-medium whitespace-nowrap ${CELL}`}><FieldName>Total</FieldName>{formatBRL(itemTotalCents(i))}</td>
              <td className={CELL}><FieldName>Situação</FieldName><span className={`inline-block rounded-full px-2 py-0.5 text-xs whitespace-nowrap ring-1 ring-inset ${BADGE[i.approval_status]}`}>{APPROVAL_LABEL[i.approval_status]}</span></td>
              {editable && (
                <td className="py-1.5 max-sm:absolute max-sm:top-1 max-sm:right-1 max-sm:p-0 max-sm:has-[form]:static max-sm:has-[form]:block max-sm:has-[form]:pt-2 sm:has-[form]:min-w-56">
                  {i.approval_status === "pending" && (
                    <ConfirmForm action={removeSoItem} fields={{ id: soId, item_id: i.id }} ariaLabel={`Remover ${i.description}`} label={<Trash2 className="size-4" aria-hidden />}
                      openerClassName="grid size-11 place-items-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-700" question="Remover este item do orçamento?" confirm="Remover item" />
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="mt-3 ml-auto grid max-w-xs grid-cols-2 gap-y-1 text-sm">
        {pending > 0 && <><dt className="text-slate-500">Aguardando aprovação</dt><dd className="num text-right">{formatBRL(pending)}</dd></>}
        <dt className="text-slate-500">Aprovado</dt><dd className="num text-right">{formatBRL(approved)}</dd>
        {discountCents > 0 && <><dt className="text-slate-500">Desconto</dt><dd className="num text-right">− {formatBRL(Math.min(discountCents, approved))}</dd></>}
        <dt className="font-semibold">Total aprovado</dt><dd className="num text-right font-semibold">{formatBRL(Math.max(0, approved - discountCents))}</dd>
      </dl>
    </div>
  );
}
