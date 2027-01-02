"use client";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { Loader2, Search } from "lucide-react";
import { findCep, findCnpj } from "@/app/app/oficina/lookup-actions";
import { Field, Input, Textarea } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/primitives";
import { isValidCnpj, maskCep, maskCnpj, maskPhone, normalizeCnpj } from "@/lib/br-forms";
import { VEHICLE_TYPE_LABEL } from "@/lib/labels";
import type { VehicleType, Workshop } from "@/lib/types";

const TYPES = Object.keys(VEHICLE_TYPE_LABEL) as VehicleType[];

/** Aplica a máscara e mantém o cursor no fim só quando a pessoa digita no fim. */
function mask(fn: (v: string) => string) {
  return (e: FormEvent<HTMLInputElement>) => {
    const el = e.currentTarget, atEnd = el.selectionStart === el.value.length;
    const next = fn(el.value);
    if (next !== el.value && atEnd) el.value = next;
  };
}

/** Campos do cadastro da oficina (usados no cadastro e na edição). CEP e CNPJ preenchem o resto. */
export function WorkshopFields({ w }: { w?: Workshop | null }) {
  const box = useRef<HTMLDivElement>(null);
  const lastCep = useRef((w?.postal_code ?? "").replace(/\D/g, ""));
  const [busy, start] = useTransition();
  const [cepNote, setCepNote] = useState<string>();
  const [cnpjNote, setCnpjNote] = useState<string>();
  const field = (name: string) => box.current?.querySelector<HTMLInputElement>(`[name="${name}"]`);
  const put = (values: object, overwrite: boolean) => {
    let n = 0;
    for (const [k, v] of Object.entries(values)) {
      const el = field(k);
      if (el && typeof v === "string" && v && (overwrite || !el.value.trim())) { el.value = v; n++; }
    }
    return n;
  };

  const cep = (value: string) => {
    const digits = value.replace(/\D/g, "");
    if (digits.length !== 8 || digits === lastCep.current) return;
    lastCep.current = digits;
    start(async () => {
      const r = await findCep(digits).catch(() => null);
      if (!r?.ok) { lastCep.current = ""; setCepNote(r?.error ?? "Sem conexão para consultar. Preencha à mão."); return; }
      put(r.data, true);
      // CEP de cidade inteira: a rua do endereço anterior não pode ficar.
      for (const k of ["street", "district"] as const) { const el = field(k); if (el && !r.data[k]) el.value = ""; }
      setCepNote(r.data.street ? "Endereço preenchido pelo CEP. Falta o número." : "Cidade preenchida pelo CEP. Complete a rua e o bairro.");
      const num = field("number");
      if (num && !num.value) num.focus();
    });
  };
  const cnpj = () => {
    const value = field("cnpj")?.value ?? "";
    if (!isValidCnpj(value)) { setCnpjNote(normalizeCnpj(value).length < 14 ? "Digite os 14 caracteres do CNPJ antes de buscar." : "Este CNPJ não é válido. Confira os números."); return; }
    start(async () => {
      const r = await findCnpj(value).catch(() => null);
      if (!r?.ok) { setCnpjNote(r?.error ?? "Sem conexão para consultar. Preencha à mão."); return; }
      const n = put(r.data, false);
      lastCep.current = (field("postal_code")?.value ?? "").replace(/\D/g, "");
      setCnpjNote(n ? "Dados públicos da empresa preenchidos. Confira antes de salvar." : "Os campos já estavam preenchidos e não foram trocados.");
    });
  };

  return (
    <div ref={box} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="CNPJ" htmlFor="cnpj" hint="Usado na análise de aprovação. A busca preenche os campos vazios com os dados públicos da empresa.">
            <div className="flex gap-2">
              <Input id="cnpj" name="cnpj" defaultValue={maskCnpj(w?.cnpj ?? "")} onInput={mask(maskCnpj)} placeholder="00.000.000/0000-00" autoCapitalize="characters" autoComplete="off" maxLength={18} className="num uppercase" />
              <button type="button" onClick={cnpj} aria-disabled={busy} className={buttonClass("secondary", "min-h-12! shrink-0")}>{busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Search className="size-4" aria-hidden />} Buscar</button>
            </div>
          </Field>
          <p role="status" className="mt-1 text-[13px] font-medium text-slate-700">{cnpjNote}</p>
        </div>
        <Field label="Nome da oficina" htmlFor="name" required><Input id="name" name="name" defaultValue={w?.name ?? ""} required maxLength={120} autoComplete="organization" /></Field>
        <Field label="Razão social" htmlFor="legal_name"><Input id="legal_name" name="legal_name" defaultValue={w?.legal_name ?? ""} /></Field>
        <Field label="Telefone / WhatsApp" htmlFor="phone"><Input id="phone" name="phone" type="tel" defaultValue={w?.phone ?? ""} onInput={mask(maskPhone)} placeholder="(11) 91234-5678" maxLength={30} autoComplete="tel" className="num" /></Field>
        <Field label="E-mail de contato" htmlFor="email"><Input id="email" name="email" type="email" defaultValue={w?.email ?? ""} autoComplete="email" /></Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-6">
        <div className="sm:col-span-6"><Field label="CEP" htmlFor="postal_code" hint="Ao completar o CEP, a rua, o bairro e a cidade são preenchidos.">
          <Input id="postal_code" name="postal_code" inputMode="numeric" defaultValue={w?.postal_code ?? ""} onInput={(e) => { mask(maskCep)(e); cep(e.currentTarget.value); }} placeholder="00000-000" maxLength={9} autoComplete="postal-code" className="num sm:max-w-48" />
        </Field>
        <p role="status" className="mt-1 text-[13px] font-medium text-slate-700">{cepNote}</p></div>
        <div className="sm:col-span-4"><Field label="Rua" htmlFor="street"><Input id="street" name="street" defaultValue={w?.street ?? ""} /></Field></div>
        <div className="sm:col-span-2"><Field label="Número" htmlFor="number"><Input id="number" name="number" defaultValue={w?.number ?? ""} /></Field></div>
        <div className="sm:col-span-2"><Field label="Bairro" htmlFor="district"><Input id="district" name="district" defaultValue={w?.district ?? ""} /></Field></div>
        <div className="sm:col-span-3"><Field label="Cidade" htmlFor="city" required><Input id="city" name="city" defaultValue={w?.city ?? ""} required /></Field></div>
        <div className="sm:col-span-1"><Field label="UF" htmlFor="state" required><Input id="state" name="state" maxLength={2} defaultValue={w?.state ?? ""} required className="uppercase" /></Field></div>
      </div>
      <Field label="Especialidades" htmlFor="specialties" hint="Separe por vírgula. Ex.: injeção eletrônica, freios, diesel, elétricos, náutica.">
        <Input id="specialties" name="specialties" defaultValue={(w?.specialties ?? []).join(", ")} />
      </Field>
      <fieldset className="min-w-0">
        <legend className="mb-1.5 text-[15px] font-semibold text-slate-800">Veículos atendidos <span className="text-accent-600" aria-hidden>*</span></legend>
        <div className="flex flex-wrap gap-2">
          {TYPES.map((t) => (
            <label key={t} className="flex min-h-11 items-center gap-2 rounded-[10px] px-3 text-[15px] ring-1 ring-inset ring-slate-200 has-[:checked]:bg-brand-50 has-[:checked]:ring-brand-300">
              <input type="checkbox" name="vehicle_types" value={t} defaultChecked={w?.vehicle_types.includes(t)} className="size-4" /> {VEHICLE_TYPE_LABEL[t]}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Sobre a oficina" htmlFor="description"><Textarea id="description" name="description" defaultValue={w?.description ?? ""} maxLength={2000} /></Field>
    </div>
  );
}
