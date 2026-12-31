"use client";
import { useState } from "react";
import { Notice } from "@/components/ui/primitives";
import { confirmationKey, planLinks, requestStatus, type CatalogName, type LinkItem, type RequestedOption } from "@/lib/workshop-requested";

/** Na entrega: o que vai reiniciar no plano, o que o cliente pediu e ficou sem vínculo, e a confirmação. */
export function DeliveryPlan({ requested, items, catalog }: {
  requested: RequestedOption[]; items: LinkItem[]; catalog: CatalogName[];
}) {
  const [marked, setMarked] = useState<string[]>([]);
  const { approved, blocked } = planLinks(items);
  const missing = requested.filter((o) => requestStatus(o, items, marked) === "missing");
  const refused = requested.filter((o) => requestStatus(o, items, marked) === "refused");
  const key = confirmationKey(missing);
  const names = (ids: string[]) => catalog.filter((c) => ids.includes(c.id)).map((c) => c.name).join(", ");
  const free = catalog.filter((c) => !approved.includes(c.id) && !blocked.includes(c.id));
  return (
    <div className="space-y-3 text-sm">
      <p><span className="text-slate-500">Reinicia no plano:</span> {names([...approved, ...marked]) || "nenhum item"}</p>
      {refused.length > 0 && <p><span className="text-slate-500">Pedido e não aprovado, segue como está no plano:</span> {refused.map((o) => o.label).join(", ")}</p>}
      <details>
        <summary className="flex min-h-11 cursor-pointer items-center text-brand-700">Marcar outros itens do plano realizados</summary>
        <div className="max-h-64 overflow-y-auto">
          {free.map((c) => (
            <label key={c.id} className="flex min-h-11 items-center gap-2">
              <input type="checkbox" name="catalog_ids" value={c.id} checked={marked.includes(c.id)} className="size-5 shrink-0"
                onChange={(e) => { const on = e.target.checked; setMarked((m) => (on ? [...m, c.id] : m.filter((x) => x !== c.id))); }} /> {c.name}
            </label>
          ))}
        </div>
      </details>
      {missing.length > 0 && (
        <Notice tone="warn">
          <p>O cliente pediu, mas nenhum item aprovado está ligado a estes pedidos no plano:</p>
          <ul className="my-1 list-disc pl-5">{missing.map((o) => <li key={o.key}>{o.label}{!o.catalogId ? " (serviço sem item do plano no cadastro)" : blocked.includes(o.catalogId) && " (o cliente recusou uma linha deste item: ele não pode ser marcado)"}</li>)}</ul>
          <p>Se foi feito, marque o item acima. Sem isso, ele continua como está no plano do cliente.</p>
          {/* A chave remonta a caixa: a confirmação vale só para a lista que está na tela. */}
          <label key={key} className="mt-1 flex min-h-11 items-center gap-2 font-semibold">
            <input type="checkbox" name="confirm_unlinked" value={key} required className="size-5 shrink-0" /> Conferi e quero entregar assim
          </label>
        </Notice>
      )}
    </div>
  );
}
