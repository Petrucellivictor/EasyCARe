"use client";
import { useId, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, FormError, Input, Select, Textarea } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/primitives";
import { DOC_TYPE_LABEL } from "@/lib/labels";
import { DEADLINE_KINDS, DEADLINE_KIND_LABEL } from "@/lib/deadlines";
import { orSessionError } from "@/lib/session-ended";
import { FILL_FUELS, FILL_FUEL_LABEL, FILL_FUEL_UNIT, isFillFuel, type FillFuel } from "@/lib/fuel";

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

export function CorrectKmForm({ action, currentKm }: { action: Act; currentKm: number }) {
  return (
    <details className="mt-4 border-t border-slate-200 pt-2">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-brand-700">Corrigir quilometragem</summary>
      <ActionForm action={action} submitLabel="Salvar correção" variant="secondary" pendingText="Recalculando…" className="pt-2">
        <p className="text-sm text-slate-600">Use quando um número foi digitado errado. A leitura antiga fica guardada, e a correção aparece no histórico com o motivo.</p>
        <Field name="km" label="Quilometragem certa" htmlFor="correct_km" hint={`Hoje: ${currentKm.toLocaleString("pt-BR")} km`} required><Input id="correct_km" name="km" inputMode="numeric" required className="num" /></Field>
        <Field label="Motivo" htmlFor="correct_reason" required><Input id="correct_reason" name="reason" required minLength={5} maxLength={300} placeholder="Ex.: digitei um zero a mais" /></Field>
      </ActionForm>
    </details>
  );
}

export function IntervalForm({ action, defaults }: { action: Act; defaults?: { km: number | null; months: number | null; skm: number | null; smonths: number | null; notes: string | null } }) {
  const id = useId(); // o plano tem um formulário por item: id repetido ligaria o rótulo ao campo errado
  return (
    <ActionForm action={action} submitLabel="Salvar intervalo" variant="secondary">
      <p className="text-xs text-slate-600">Use os valores do manual do seu veículo. O EasyCARe considera o que ocorrer primeiro: km ou tempo.</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="A cada (km)" htmlFor={`${id}-km_interval`}><Input id={`${id}-km_interval`} name="km_interval" inputMode="numeric" defaultValue={defaults?.km ?? ""} className="num" /></Field>
        <Field label="Ou a cada (meses)" htmlFor={`${id}-months_interval`}><Input id={`${id}-months_interval`} name="months_interval" inputMode="numeric" defaultValue={defaults?.months ?? ""} className="num" /></Field>
        <Field label="Uso severo (km)" htmlFor={`${id}-severe_km_interval`}><Input id={`${id}-severe_km_interval`} name="severe_km_interval" inputMode="numeric" defaultValue={defaults?.skm ?? ""} className="num" /></Field>
        <Field label="Uso severo (meses)" htmlFor={`${id}-severe_months_interval`}><Input id={`${id}-severe_months_interval`} name="severe_months_interval" inputMode="numeric" defaultValue={defaults?.smonths ?? ""} className="num" /></Field>
      </div>
      <Field label="Fonte / observação" htmlFor={`${id}-technical_notes`} hint="Ex.: Manual do proprietário, página 120."><Input id={`${id}-technical_notes`} name="technical_notes" defaultValue={defaults?.notes ?? ""} /></Field>
    </ActionForm>
  );
}

export function VoidForm({ action }: { action: Act }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="-my-2 inline-flex min-h-11 items-center text-xs text-slate-500 hover:text-status-overdue-ink hover:underline">Anular registro</button>;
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

/** Leitura para quem não edita: só os campos preenchidos, com a fonte. */
export function SpecsView({ values }: { values: Record<string, unknown> }) {
  const text = (v: unknown) => (typeof v === "number" ? v.toLocaleString("pt-BR") : typeof v === "string" ? v.trim() : "");
  const rows = SPEC_FIELDS.map(([name, label]) => ({ name, label, value: text(values[name]) })).filter((r) => r.value !== "");
  if (rows.length === 0) return <p className="text-sm text-slate-600">Nenhuma especificação cadastrada. O titular, um administrador ou um gestor da conta pode preencher.</p>;
  const source = text(values.source_reference);
  return (
    <>
      <dl className="grid gap-x-8 sm:grid-cols-2">
        {rows.map((r) => <div key={r.name} className="flex justify-between gap-4 border-b border-slate-200 py-3 text-sm"><dt className="text-slate-600">{r.label}</dt><dd className="num text-right font-medium">{r.value}</dd></div>)}
      </dl>
      <p className="mt-4 text-sm text-slate-600">Fonte: {source || "não informada"}</p>
    </>
  );
}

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

const errorOf = (r: unknown): string | null => (typeof r === "object" && r !== null && "error" in r && typeof r.error === "string" ? r.error : null);

/** Ação com confirmação em dois toques. Se a ação devolver `{ error }`, a mensagem aparece aqui. */
export function ConfirmButton({ action, label, confirmLabel, variant = "secondary" }: { action: () => Promise<unknown>; label: string; confirmLabel: string; variant?: "secondary" | "danger" | "ghost" }) {
  const [armed, setArmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = () => start(async () => { const r = await orSessionError(action()); setError(errorOf(r)); setArmed(false); });
  return (
    <span className="inline-flex flex-col items-end gap-1">
      {armed ? (
        <span className="inline-flex gap-2">
          <button type="button" disabled={pending} onClick={run} className={buttonClass("danger", "min-h-11 px-3 text-xs")}>{pending ? "Aguarde…" : confirmLabel}</button>
          <button type="button" onClick={() => setArmed(false)} className={buttonClass("ghost", "min-h-11 px-3 text-xs")}>Cancelar</button>
        </span>
      ) : <button type="button" onClick={() => { setError(null); setArmed(true); }} className={buttonClass(variant, "min-h-11 px-3 text-xs")}>{label}</button>}
      <FormError message={error ?? undefined} />
    </span>
  );
}

/** Liga e desliga na hora. Se o servidor não gravar, volta ao valor anterior e diz por quê. */
export function ToggleSwitch({ action, enabled, label }: { action: (v: boolean) => Promise<{ error?: string }>; enabled: boolean; label: string }) {
  const [on, setOn] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const toggle = () => {
    const next = !on;
    setOn(next); setError(null);
    start(async () => {
      let failed: string | null;
      try {
        failed = errorOf(await orSessionError(action(next)));
      } catch (e) {
        unstable_rethrow(e); // redirecionamento: o Next conduz
        failed = "Não foi possível salvar. Confira a conexão e tente de novo.";
      }
      if (failed) { setOn(!next); setError(failed); }
    });
  };
  return (
    <>
      <button type="button" role="switch" aria-checked={on} aria-label={label} aria-busy={pending} onClick={() => { if (!pending) toggle(); }}
        className="-my-2.5 inline-flex size-11 shrink-0 items-center rounded-xl">
        <span aria-hidden className={`inline-flex h-6 w-11 items-center rounded-full transition ${on ? "bg-brand-600" : "bg-slate-300"}`}>
          <span className={`inline-block size-5 rounded-full bg-panel shadow transition ${on ? "translate-x-5" : "translate-x-0.5"}`} />
        </span>
      </button>
      {error && <div className="w-full"><FormError message={error} /></div>}
    </>
  );
}

export function DeadlineForm({ action, documents }: { action: Act; documents: { id: string; title: string }[] }) {
  return (
    <ActionForm action={action} submitLabel="Cadastrar prazo">
      <Field label="Tipo" htmlFor="dl_kind" required>
        <Select id="dl_kind" name="kind" defaultValue="licensing">
          {DEADLINE_KINDS.map((k) => <option key={k} value={k}>{DEADLINE_KIND_LABEL[k]}</option>)}
        </Select>
      </Field>
      <Field label="Nome (opcional)" htmlFor="dl_title" hint="Ex.: Licenciamento 2027. Sem nome, usamos o tipo."><Input id="dl_title" name="title" maxLength={120} /></Field>
      <Field label="Vence em" htmlFor="dl_due" required hint="Use a data do documento ou do calendário do Detran."><Input id="dl_due" name="due_on" type="date" required /></Field>
      {documents.length > 0 && (
        <Field label="Documento relacionado (opcional)" htmlFor="dl_doc">
          <Select id="dl_doc" name="document_id" defaultValue="">
            <option value="">Nenhum</option>
            {documents.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
          </Select>
        </Field>
      )}
      <Field label="Observações (opcional)" htmlFor="dl_notes"><Textarea id="dl_notes" name="notes" rows={2} maxLength={500} /></Field>
    </ActionForm>
  );
}

export function DeadlineActions({ complete, reschedule, cancel, dueOn }: { complete: Act; reschedule: Act; cancel: Act; dueOn: string }) {
  const [mode, setMode] = useState<"none" | "done" | "date" | "cancel">("none");
  const btn = "inline-flex min-h-11 items-center rounded-[12px] px-3 text-sm font-semibold transition-colors";
  return (
    <div className="w-full">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Ações do prazo">
        <button type="button" aria-expanded={mode === "done"} onClick={() => setMode(mode === "done" ? "none" : "done")} className={`${btn} ${mode === "done" ? "bg-accent-500 text-brand-950" : "bg-accent-50 text-accent-700 hover:brightness-95"}`}>Concluir</button>
        <button type="button" aria-expanded={mode === "date"} onClick={() => setMode(mode === "date" ? "none" : "date")} className={`${btn} text-slate-600 hover:bg-slate-100`}>Corrigir data</button>
        <button type="button" aria-expanded={mode === "cancel"} onClick={() => setMode(mode === "cancel" ? "none" : "cancel")} className={`${btn} text-slate-600 hover:bg-slate-100`}>Cancelar</button>
      </div>
      {mode === "done" && (
        <ActionForm action={complete} submitLabel="Confirmar conclusão" variant="accent" className="mt-3 rounded-[14px] bg-slate-50 p-3">
          <Field label="Próximo vencimento (opcional)" htmlFor="next_due" hint="Informe para já criar o prazo do próximo período.">
            <Input id="next_due" name="next_due" type="date" min={dueOn} />
          </Field>
        </ActionForm>
      )}
      {mode === "date" && (
        <ActionForm action={reschedule} submitLabel="Salvar data" variant="secondary" className="mt-3 rounded-[14px] bg-slate-50 p-3">
          <Field label="Nova data" htmlFor="due_fix"><Input id="due_fix" name="due_on" type="date" required defaultValue={dueOn} /></Field>
        </ActionForm>
      )}
      {mode === "cancel" && (
        <ActionForm action={cancel} submitLabel="Cancelar prazo" variant="danger" className="mt-3 rounded-[14px] bg-red-50/50 p-3">
          <Field label="Motivo" htmlFor="dl_reason" hint="O prazo continua no histórico, marcado como cancelado."><Input id="dl_reason" name="reason" required minLength={5} /></Field>
        </ActionForm>
      )}
    </div>
  );
}

export function FuelForm({ action, currentKm, today }: { action: Act; currentKm: number; today: string }) {
  const [fuel, setFuel] = useState<FillFuel>("gasoline");
  const unit = FILL_FUEL_UNIT[fuel];
  return (
    <ActionForm action={action} submitLabel="Registrar abastecimento">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Data" htmlFor="f_date" required><Input id="f_date" name="filled_at" type="date" required defaultValue={today} max={today} /></Field>
        <Field name="km" label="Km no painel" htmlFor="f_km" required><Input id="f_km" name="km" inputMode="numeric" required placeholder={String(currentKm)} className="num" /></Field>
      </div>
      <Field label="Combustível" htmlFor="f_fuel" required>
        <Select id="f_fuel" name="fuel" value={fuel} onChange={(e) => { const v = e.target.value; if (isFillFuel(v)) setFuel(v); }}>
          {FILL_FUELS.map((f) => <option key={f} value={f}>{FILL_FUEL_LABEL[f]}</option>)}
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field name="quantity" label={`Quantidade (${unit})`} htmlFor="f_qty" required><Input id="f_qty" name="quantity" inputMode="decimal" required placeholder="40,00" className="num" /></Field>
        <Field name="total" label="Valor pago (R$)" htmlFor="f_total" required><Input id="f_total" name="total" inputMode="decimal" required placeholder="240,00" className="num" /></Field>
      </div>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
        <input type="checkbox" name="full_tank" defaultChecked className="size-5 accent-[var(--color-accent-500)]" /> Completei o tanque
      </label>
      <p className="-mt-2 text-xs text-slate-500">O consumo é calculado entre dois tanques completos. Abastecimentos parciais entram na conta do trecho.</p>
      <Field label="Posto (opcional)" htmlFor="f_station"><Input id="f_station" name="station" maxLength={120} /></Field>
    </ActionForm>
  );
}
