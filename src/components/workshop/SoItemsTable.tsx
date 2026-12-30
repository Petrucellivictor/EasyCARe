import { Trash2 } from "lucide-react";
import { APPROVAL_LABEL } from "@/lib/labels";
import { formatBRL, itemTotalCents } from "@/lib/format";
import type { ItemApprovalStatus, ServiceOrderItem } from "@/lib/types";
import { removeSoItem } from "@/app/app/oficina/actions";

const BADGE: Record<ItemApprovalStatus, string> = {
  pending: "bg-amber-50 text-amber-800 ring-amber-200",
  approved: "bg-green-50 text-green-800 ring-green-200",
  rejected: "bg-slate-100 text-slate-500 ring-slate-200 line-through decoration-slate-400",
};

/**
 * Itens do orçamento. `editable`: oficina pode remover itens pendentes.
 * `selectable`: cliente marca itens pendentes para aprovar (o formulário fica no componente pai).
 */
export function SoItemsTable({ items, discountCents, soId, editable, selectable }: {
  items: ServiceOrderItem[]; discountCents: number; soId: string; editable?: boolean; selectable?: boolean;
}) {
  if (items.length === 0) return <p className="text-sm text-slate-500">Nenhum item no orçamento ainda.</p>;
  const sum = (s: ItemApprovalStatus) => items.filter((i) => i.approval_status === s).reduce((t, i) => t + itemTotalCents(i), 0);
  const approved = sum("approved");
  const pending = sum("pending");
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
          <tr>
            {selectable && <th className="w-10 py-2"><span className="sr-only">Aprovar</span></th>}
            <th className="py-2 pr-2">Item</th><th className="py-2 pr-2 text-right">Qtd.</th><th className="py-2 pr-2 text-right">Unitário</th>
            <th className="py-2 pr-2 text-right">Total</th><th className="py-2 pr-2">Situação</th>{editable && <th className="w-10" />}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {items.map((i) => (
            <tr key={i.id} className="align-top">
              {selectable && (
                <td className="py-2.5">
                  {i.approval_status === "pending" && (
                    <input type="checkbox" name="approved" value={i.id} defaultChecked aria-label={`Aprovar ${i.description}`} className="size-5" />
                  )}
                </td>
              )}
              <td className="py-2.5 pr-2">
                <div className="font-medium">{i.description}</div>
                <div className="text-xs text-slate-500">
                  {i.kind === "part" ? "Peça" : "Serviço"}{i.part_brand && ` · ${i.part_brand}`}{i.part_reference && ` · ref. ${i.part_reference}`}
                  {i.is_additional && <span className="ml-1 rounded bg-orange-50 px-1 text-accent-700">adicional</span>}
                </div>
              </td>
              <td className="num py-2.5 pr-2 text-right">{Number(i.quantity).toLocaleString("pt-BR")}</td>
              <td className="num py-2.5 pr-2 text-right">{formatBRL(i.unit_price_cents)}</td>
              <td className="num py-2.5 pr-2 text-right font-medium">{formatBRL(itemTotalCents(i))}</td>
              <td className="py-2.5 pr-2"><span className={`inline-block rounded-full px-2 py-0.5 text-xs ring-1 ring-inset ${BADGE[i.approval_status]}`}>{APPROVAL_LABEL[i.approval_status]}</span></td>
              {editable && (
                <td className="py-1.5">
                  {i.approval_status === "pending" && (
                    <form action={removeSoItem}>
                      <input type="hidden" name="id" value={soId} /><input type="hidden" name="item_id" value={i.id} />
                      <button className="grid size-11 place-items-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-700" aria-label={`Remover ${i.description}`}><Trash2 className="size-4" /></button>
                    </form>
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
