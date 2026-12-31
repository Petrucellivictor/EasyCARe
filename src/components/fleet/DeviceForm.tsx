"use client";
import type { DeviceState } from "@/app/app/veiculos/[id]/viagem/actions";
import { Field, FormError, Input, Select, SubmitButton } from "@/components/ui/form";
import { useKeepAction } from "@/components/ui/useKeepAction";
import { SecretBox } from "./SecretBox";

export function DeviceForm({ action, kinds }: { action: (s: DeviceState, f: FormData) => Promise<DeviceState>; kinds: { value: string; label: string }[] }) {
  const { state, pending, props } = useKeepAction(action, undefined, (s) => Boolean(s?.secret));
  return (
    <div className="space-y-5">
      {state?.secret && <SecretBox secret={state.secret} title={`Token de “${state.name}”`} note="Cole no sistema do aparelho agora. Por segurança, ele não será mostrado de novo." />}
      <form {...props} className="space-y-4">
        <Field label="Tipo" htmlFor="dev-kind"><Select id="dev-kind" name="kind" defaultValue={kinds[0]?.value}>{kinds.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</Select></Field>
        <Field label="Nome do aparelho" htmlFor="dev-name"><Input id="dev-name" name="name" required minLength={2} maxLength={60} placeholder="Ex.: Rastreador do baú" /></Field>
        <label className="flex min-h-11 gap-3 text-sm text-slate-700"><input type="checkbox" name="consent" required className="mt-0.5 size-5 shrink-0 accent-[#1b4f8a]" /> <span>Autorizo o EasyCARe a receber a quilometragem deste aparelho e confirmo que quem dirige o veículo foi avisado. Posso desligar quando quiser.</span></label>
        <FormError message={state?.error} />
        <SubmitButton pending={pending} variant="secondary" pendingText="Criando…">Criar token do aparelho</SubmitButton>
      </form>
    </div>
  );
}
