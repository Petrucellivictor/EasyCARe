"use client";
import { useRef } from "react";
import { Field, Input, Select } from "@/components/ui/form";
import type { CatalogName, RequestedOption } from "@/lib/workshop-requested";

/**
 * Descrição e vínculo com o plano. Escolher um pedido do cliente preenche os dois, e o mecânico pode trocar.
 * Nada é ligado por semelhança de nome. Campos sem estado: o formulário se limpa sozinho depois de salvar.
 */
export function RequestedLink({ requested, catalog }: { requested: RequestedOption[]; catalog: CatalogName[] }) {
  const link = useRef<HTMLSelectElement>(null);
  const text = useRef<HTMLInputElement>(null);
  const pick = (key: string) => {
    const o = requested.find((x) => x.key === key);
    if (link.current) link.current.value = o?.catalogId ?? "";
    if (text.current && (!text.current.value || requested.some((x) => x.label === text.current?.value))) text.current.value = o?.label ?? "";
  };
  return (
    <>
      {requested.length > 0 && (
        <div className="sm:col-span-2">
          <Field label="Atende a um pedido do cliente?" htmlFor="requested_key" hint="Escolher um pedido preenche a descrição e o item do plano. Confira antes de adicionar.">
            <Select id="requested_key" name="requested_key" defaultValue="" onChange={(e) => pick(e.target.value)}>
              <option value="">Não, é outro serviço ou peça</option>
              {requested.map((o) => <option key={o.key} value={o.key}>{o.label}{o.catalogId ? "" : " (sem item do plano no cadastro)"}</option>)}
            </Select>
          </Field>
        </div>
      )}
      <div className="sm:col-span-2">
        <Field label="Item do plano de manutenção" htmlFor="catalog_id" hint="Com o item escolhido e aprovado pelo cliente, a entrega reinicia a contagem no plano do veículo.">
          <Select ref={link} id="catalog_id" name="catalog_id" defaultValue=""><option value="">Não faz parte do plano</option>{catalog.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        </Field>
      </div>
      <div className="sm:col-span-2"><Field label="Descrição" htmlFor="description" required><Input ref={text} id="description" name="description" required maxLength={200} /></Field></div>
    </>
  );
}
