"use client";
import { useState, useTransition } from "react";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/primitives";
import { DOC_TYPE_LABEL } from "@/lib/labels";

type State = { error?: string; ok?: string } | undefined;
type Act = (s: State, f: FormData) => Promise<State>;

export function OdometerForm({ action, currentKm, weekly }: { action: Act; currentKm: number; weekly: number | null }) {
  return (
    <ActionForm action={action} submitLabel="Atualizar quilometragem" pendingText="Recalculando…">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Quilometragem atual do odômetro" htmlFor="km" hint={`Última registrada: ${currentKm.toLocaleString("pt-BR")} km`}>
          <Input id="km" name="km" inputMode="numeric" required className="num" placeholder={String(currentKm)} />
        </Field>
        <Field label="Média semanal (opcional)" htmlFor="weekly_km_avg" hint="Ajuste se sua rotina mudou.">
          <Input id="weekly_km_avg" name="weekly_km_avg" inputMode="numeric" className="num" placeholder={weekly ? String(weekly) : "Ex.: 300"} />
        </Field>
      </div>
      <Field label="Observação" htmlFor="note"><Input id="note" name="note" maxLength={500} /></Field>
    </ActionForm>
  );
}

export function IntervalForm({ action, defaults }: { action: Act; defaults?: { km: number | null; months: number | null; skm: number | null; smonths: number | null; notes: string | null } }) {
  return (
    <ActionForm action={action} submitLabel="Salvar intervalo" variant="secondary">
      <p className="text-xs text-slate-600">Use os valores do manual do seu veículo. O EasyCARe considera o que ocorrer primeiro: km ou tempo.</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="A cada (km)" htmlFor="km_interval"><Input id="km_interval" name="km_interval" inputMode="numeric" defaultValue={defaults?.km ?? ""} className="num" /></Field>
        <Field label="Ou a cada (meses)" htmlFor="months_interval"><Input id="months_interval" name="months_interval" inputMode="numeric" defaultValue={defaults?.months ?? ""} className="num" /></Field>
        <Field label="Uso severo (km)" htmlFor="severe_km_interval"><Input id="severe_km_interval" name="severe_km_interval" inputMode="numeric" defaultValue={defaults?.skm ?? ""} className="num" /></Field>
        <Field label="Uso severo (meses)" htmlFor="severe_months_interval"><Input id="severe_months_interval" name="severe_months_interval" inputMode="numeric" defaultValue={defaults?.smonths ?? ""} className="num" /></Field>
      </div>
      <Field label="Fonte / observação" htmlFor="technical_notes" hint="Ex.: Manual do proprietário, página 120."><Input id="technical_notes" name="technical_notes" defaultValue={defaults?.notes ?? ""} /></Field>
    </ActionForm>
  );
}

export function VoidForm({ action }: { action: Act }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="text-xs text-slate-500 hover:text-status-overdue-ink hover:underline">Anular registro</button>;
  return (
    <ActionForm action={action} submitLabel="Confirmar anulação" variant="danger" className="mt-3 rounded-xl bg-red-50/50 p-3">
      <Field label="Motivo da anulação" htmlFor="reason" hint="O registro continuará no histórico, marcado como anulado."><Input id="reason" name="reason" required minLength={3} /></Field>
    </ActionForm>
  );
}

export function DocumentForm({ action }: { action: Act }) {
  return (
    <ActionForm action={action} submitLabel="Enviar documento" pendingText="Enviando…">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Arquivo" htmlFor="file" hint="PDF ou imagem até 15 MB"><Input id="file" name="file" type="file" required accept="application/pdf,image/jpeg,image/png,image/webp,image/heic" /></Field>
        <Field label="Tipo" htmlFor="doc_type">
          <Select id="doc_type" name="doc_type" defaultValue="registration">
            {Object.entries(DOC_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Field label="Título" htmlFor="title"><Input id="title" name="title" maxLength={160} placeholder="Ex.: CRLV 2026" /></Field>
        <Field label="Validade (opcional)" htmlFor="expires_at"><Input id="expires_at" name="expires_at" type="date" /></Field>
      </div>
    </ActionForm>
  );
}

const SPEC_FIELDS: [string, string, string?][] = [
  ["oil_capacity_l", "Capacidade de óleo (litros)", "Ex.: 3,5"],
  ["oil_spec", "Especificação do óleo", "Ex.: 5W30 API SP"],
  ["oil_filter", "Filtro de óleo compatível"],
  ["spark_plug_spec", "Velas (tipo e especificação)"],
  ["fuel_system", "Sistema de alimentação"],
  ["cooling_system", "Sistema de arrefecimento"],
  ["transmission_spec", "Transmissão (óleo/fluido)"],
  ["belts_components", "Correias e componentes"],
  ["tire_size_front", "Pneu dianteiro (medida)"],
  ["tire_size_rear", "Pneu traseiro (medida)"],
  ["tire_pressure_front", "Calibragem dianteira", "Ex.: 32 psi"],
  ["tire_pressure_rear", "Calibragem traseira"],
];

export function SpecsForm({ action, values }: { action: Act; values: Record<string, string | number | null> }) {
  return (
    <ActionForm action={action} submitLabel="Salvar especificações">
      <div className="grid gap-3 sm:grid-cols-2">
        {SPEC_FIELDS.map(([name, label, ph]) => (
          <Field key={name} label={label} htmlFor={name}><Input id={name} name={name} defaultValue={values[name] ?? ""} placeholder={ph} /></Field>
        ))}
      </div>
      <Field label="Fonte das informações" htmlFor="source_reference" hint="Ex.: Manual do proprietário, etiqueta da porta, catálogo do fabricante da peça."><Textarea id="source_reference" name="source_reference" defaultValue={values.source_reference ?? ""} className="min-h-16" /></Field>
    </ActionForm>
  );
}

export function ConfirmButton({ action, label, confirmLabel, variant = "secondary" }: { action: () => Promise<unknown>; label: string; confirmLabel: string; variant?: "secondary" | "danger" | "ghost" }) {
  const [armed, setArmed] = useState(false);
  const [pending, start] = useTransition();
  return armed ? (
    <span className="inline-flex gap-2">
      <button type="button" disabled={pending} onClick={() => start(async () => { await action(); setArmed(false); })} className={buttonClass("danger", "min-h-9 px-3 text-xs")}>{pending ? "Aguarde…" : confirmLabel}</button>
      <button type="button" onClick={() => setArmed(false)} className={buttonClass("ghost", "min-h-9 px-3 text-xs")}>Cancelar</button>
    </span>
  ) : (
    <button type="button" onClick={() => setArmed(true)} className={buttonClass(variant, "min-h-9 px-3 text-xs")}>{label}</button>
  );
}

export function ToggleSwitch({ action, enabled, label }: { action: (v: boolean) => Promise<void>; enabled: boolean; label: string }) {
  const [on, setOn] = useState(enabled);
  const [pending, start] = useTransition();
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={pending}
      onClick={() => start(async () => { const v = !on; setOn(v); await action(v); })}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${on ? "bg-brand-600" : "bg-slate-300"}`}>
      <span className={`inline-block size-5 rounded-full bg-panel shadow transition ${on ? "translate-x-5" : "translate-x-0.5"}`} />
    </button>
  );
}
