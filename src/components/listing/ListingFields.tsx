import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { CONDITION_LABEL, CONDITIONS, formatPhone, UFS, type ListingCondition } from "@/lib/listings";

export interface ListingValues {
  title: string; price_cents: number | null; description: string | null; condition: ListingCondition | null; city: string; state: string;
  contact_name: string | null; contact_phone: string | null; contact_email: string | null; contact_whatsapp: boolean; show_maintenance_history: boolean;
}
const CHECK = "mt-0.5 size-5 shrink-0 accent-brand-500";

/** Campos do anúncio, usados na criação e na edição. */
export function ListingFields({ v }: { v: ListingValues }) {
  const price = v.price_cents === null ? "" : (v.price_cents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 });
  return (
    <>
      <Field label="Título" htmlFor="title" hint="Marca, modelo, versão e ano ajudam na busca." required><Input id="title" name="title" defaultValue={v.title} required minLength={5} maxLength={120} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Preço (R$)" htmlFor="price" required><Input id="price" name="price" inputMode="decimal" defaultValue={price} placeholder="Ex.: 65.900,00" required className="num" /></Field>
        <Field label="Estado de conservação" htmlFor="condition" hint="Aparece como avaliação do vendedor." required>
          <Select id="condition" name="condition" defaultValue={v.condition ?? ""} required><option value="" disabled>Escolha</option>{CONDITIONS.map((c) => <option key={c} value={c}>{CONDITION_LABEL[c]}</option>)}</Select>
        </Field>
      </div>
      <Field label="Descrição" htmlFor="description" hint="Conte itens de série, revisões, pneus e o que precisa de atenção. Não escreva placa, inscrição, RENAVAM ou chassi."><Textarea id="description" name="description" defaultValue={v.description ?? ""} maxLength={5000} className="min-h-36" /></Field>
      <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
        <Field label="Cidade" htmlFor="city" required><Input id="city" name="city" defaultValue={v.city} required minLength={2} maxLength={80} /></Field>
        <Field label="UF" htmlFor="state" required><Select id="state" name="state" defaultValue={v.state} required><option value="" disabled>UF</option>{UFS.map((u) => <option key={u}>{u}</option>)}</Select></Field>
      </div>
      <fieldset className="space-y-4 rounded-[10px] bg-slate-50 p-4">
        <legend className="float-left mb-1 w-full font-bold">Contato</legend>
        <p className="clear-both text-sm text-slate-600">Só quem entra na conta do EasyCARe vê estes dados. Informe telefone, e-mail ou os dois.</p>
        <Field label="Nome" htmlFor="contact_name" required><Input id="contact_name" name="contact_name" defaultValue={v.contact_name ?? ""} required minLength={2} maxLength={80} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Telefone com DDD" htmlFor="contact_phone"><Input id="contact_phone" name="contact_phone" type="tel" defaultValue={v.contact_phone ? formatPhone(v.contact_phone) : ""} placeholder="(11) 99999-0000" className="num" /></Field>
          <Field label="E-mail" htmlFor="contact_email"><Input id="contact_email" name="contact_email" type="email" defaultValue={v.contact_email ?? ""} maxLength={160} /></Field>
        </div>
        <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" name="contact_whatsapp" defaultChecked={v.contact_whatsapp} className={CHECK} /> Este telefone atende no WhatsApp</label>
      </fieldset>
      <label className="flex items-start gap-3 rounded-[10px] p-4 text-sm ring-1 ring-slate-200 ring-inset">
        <input type="checkbox" name="show_maintenance_history" defaultChecked={v.show_maintenance_history} className={CHECK} />
        <span><span className="font-bold">Autorizo mostrar o indicador do histórico de manutenção</span>
          <span className="mt-1 block text-slate-600">O anúncio mostra só números: quantidade de serviços, data do último, regularidade, parte preventiva e, se houver, correções de quilometragem ou de horas. Valores, notas e documentos não aparecem. Você pode desligar quando quiser.</span></span>
      </label>
    </>
  );
}
