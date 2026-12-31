"use client";
import { Field, FormError, Input, Select, SubmitButton } from "@/components/ui/form";
import type { SecretState } from "@/app/app/frota/actions";
import { useKeepAction } from "@/components/ui/useKeepAction";
import { SecretBox } from "./SecretBox";

export function KeyForm({ action, scopes }: { action: (s: SecretState, f: FormData) => Promise<SecretState>; scopes: { value: string; label: string }[] }) {
  const { state, pending, props } = useKeepAction(action, undefined, (s) => Boolean(s?.secret));
  return (
    <div className="space-y-5">
      {state?.secret && <SecretBox secret={state.secret} title={`Chave “${state.name}” criada`} note="Copie agora e guarde em um lugar seguro. Por segurança, ela não será mostrada de novo." />}
      <form {...props} className="space-y-4">
        <Field label="Nome da chave" htmlFor="key-name" hint="Diga onde ela será usada, por exemplo: ERP da empresa."><Input id="key-name" name="name" required minLength={2} maxLength={60} /></Field>
        <fieldset><legend className="mb-1.5 text-sm font-semibold text-slate-800">O que ela pode fazer</legend>
          {scopes.map((s, i) => <label key={s.value} className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" name="scopes" value={s.value} defaultChecked={i === 0} className="size-5 accent-[#1b4f8a]" /> {s.label}</label>)}
        </fieldset>
        <Field label="Validade" htmlFor="key-days"><Select id="key-days" name="days" defaultValue="365"><option value="30">30 dias</option><option value="90">90 dias</option><option value="365">1 ano</option><option value="730">2 anos</option></Select></Field>
        <FormError message={state?.error} />
        <SubmitButton pending={pending} pendingText="Criando…">Criar chave</SubmitButton>
      </form>
    </div>
  );
}
