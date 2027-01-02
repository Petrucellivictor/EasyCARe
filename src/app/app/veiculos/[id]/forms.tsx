"use client";
import { useId, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, FormError, Input, Select, Textarea } from "@/components/ui/form";
import { DOC_TYPE_LABEL } from "@/lib/labels";
import { DEADLINE_KIND_LABEL, deadlineKindsFor } from "@/lib/deadlines";
import type { FuelType, VehicleType } from "@/lib/types";
import { formatUsage, hasTractionBattery, isElectric, isWatercraft, usageCopy } from "@/lib/usage";
import { orSessionError } from "@/lib/session-ended";
import { FILL_FUELS, FILL_FUEL_LABEL, FILL_FUEL_UNIT, isFillFuel, type FillFuel } from "@/lib/fuel";

type State = { error?: string; ok?: string } | undefined;
type Act = (s: State, f: FormData) => Promise<State>;

export function OdometerForm({ action, currentKm, weekly, type }: { action: Act; currentKm: number; weekly: number | null; type: VehicleType }) {
  const copy = usageCopy(type);
  return (
    <ActionForm action={action} submitLabel={copy.updateLong} pendingText="Recalculando…">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={copy.panel} htmlFor="km" hint={`Último registro: ${formatUsage(currentKm, type)}`}>
          <Input id="km" name="km" inputMode="numeric" required className="num" placeholder={String(currentKm)} />
        </Field>
        <Field label="Média semanal (opcional)" htmlFor="weekly_km_avg" hint="Ajuste se sua rotina mudou.">
          <Input id="weekly_km_avg" name="weekly_km_avg" inputMode="numeric" className="num" placeholder={weekly ? String(weekly) : copy.averageExample} />
        </Field>
      </div>
      <Field label="Observação" htmlFor="note"><Input id="note" name="note" maxLength={500} /></Field>
    </ActionForm>
  );
}

export function CorrectKmForm({ action, currentKm, type }: { action: Act; currentKm: number; type: VehicleType }) {
  const copy = usageCopy(type);
  return (
    <details className="mt-4 border-t border-slate-200 pt-2">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-brand-700">{copy.correct}</summary>
      <ActionForm action={action} submitLabel="Salvar correção" variant="secondary" pendingText="Recalculando…" className="pt-2">
        <p className="text-sm text-slate-600">Use quando um número foi digitado errado. A leitura antiga fica guardada, e a correção aparece no histórico com o motivo.</p>
        <Field name="km" label={copy.right} htmlFor="correct_km" hint={`Hoje: ${formatUsage(currentKm, type)}`} required><Input id="correct_km" name="km" inputMode="numeric" required className="num" /></Field>
        <Field label="Motivo" htmlFor="correct_reason" required><Input id="correct_reason" name="reason" required minLength={5} maxLength={300} placeholder="Ex.: digitei um zero a mais" /></Field>
      </ActionForm>
    </details>
  );
}

export function IntervalForm({ action, type, defaults }: { action: Act; type: VehicleType; defaults?: { km: number | null; months: number | null; skm: number | null; smonths: number | null; notes: string | null } }) {
  const id = useId(); // o plano tem um formulário por item: id repetido ligaria o rótulo ao campo errado
  const copy = usageCopy(type);
  return (
    <ActionForm action={action} submitLabel="Salvar intervalo" variant="secondary">
      <p className="text-[13px] text-slate-600">{copy.intervalHelp}</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label={copy.interval} htmlFor={`${id}-km_interval`}><Input id={`${id}-km_interval`} name="km_interval" inputMode="numeric" defaultValue={defaults?.km ?? ""} className="num" /></Field>
        <Field label="Ou a cada (meses)" htmlFor={`${id}-months_interval`}><Input id={`${id}-months_interval`} name="months_interval" inputMode="numeric" defaultValue={defaults?.months ?? ""} className="num" /></Field>
        <Field label={copy.severe} htmlFor={`${id}-severe_km_interval`}><Input id={`${id}-severe_km_interval`} name="severe_km_interval" inputMode="numeric" defaultValue={defaults?.skm ?? ""} className="num" /></Field>
        <Field label="Uso severo (meses)" htmlFor={`${id}-severe_months_interval`}><Input id={`${id}-severe_months_interval`} name="severe_months_interval" inputMode="numeric" defaultValue={defaults?.smonths ?? ""} className="num" /></Field>
      </div>
      <Field label="Fonte / observação" htmlFor={`${id}-technical_notes`} hint="Ex.: Manual do proprietário, página 120."><Input id={`${id}-technical_notes`} name="technical_notes" defaultValue={defaults?.notes ?? ""} /></Field>
    </ActionForm>
  );
}

export function VoidForm({ action }: { action: Act }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="-my-2 inline-flex min-h-11 items-center text-[13px] text-slate-500 hover:text-status-overdue-ink hover:underline">Anular registro</button>;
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

/** Campo, rótulo, exemplo e onde ele faz sentido. Campo já preenchido aparece sempre. */
type SpecField = [name: string, label: string, example?: string, only?: "combustion" | "electric" | "land" | "water"];
const SPEC_FIELDS: SpecField[] = [
  ["battery_capacity_kwh", "Capacidade da bateria (kWh)", "Ex.: 44,9", "electric"],
  ["charge_connector", "Conector e potência de recarga", "Ex.: Tipo 2, 7 kW", "electric"],
  ["electric_range_km", "Autonomia elétrica (km)", "Ex.: 290", "electric"],
  ["oil_capacity_l", "Capacidade de óleo (litros)", "Ex.: 3,5", "combustion"],
  ["oil_spec", "Especificação do óleo", "Ex.: 5W30 API SP", "combustion"],
  ["oil_filter", "Filtro de óleo compatível", undefined, "combustion"],
  ["spark_plug_spec", "Velas (tipo e especificação)", undefined, "combustion"],
  ["fuel_system", "Sistema de alimentação", undefined, "combustion"],
  ["cooling_system", "Sistema de arrefecimento"],
  ["transmission_spec", "Transmissão (óleo/fluido)"],
  ["belts_components", "Correias e componentes"],
  ["propeller_spec", "Hélice ou turbina (medida e material)", "Ex.: 3 pás, 14 x 19, alumínio", "water"],
  ["tire_size_front", "Pneu dianteiro (medida)", undefined, "land"],
  ["tire_size_rear", "Pneu traseiro (medida)", undefined, "land"],
  ["tire_pressure_front", "Calibragem dianteira", "Ex.: 32 psi", "land"],
  ["tire_pressure_rear", "Calibragem traseira", undefined, "land"],
];
function specFieldsFor(v: { vehicle_type: VehicleType; fuel: FuelType | null }, values: Record<string, unknown>): SpecField[] {
  const fits = { combustion: !isElectric(v), electric: hasTractionBattery(v), land: !isWatercraft(v.vehicle_type), water: isWatercraft(v.vehicle_type) };
  return SPEC_FIELDS.filter(([name, , , only]) => !only || fits[only] || (values[name] != null && values[name] !== ""));
}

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

export function SpecsForm({ action, vehicle, values }: { action: Act; vehicle: { vehicle_type: VehicleType; fuel: FuelType | null }; values: Record<string, string | number | null> }) {
  return (
    <ActionForm action={action} submitLabel="Salvar especificações">
      <div className="grid gap-3 sm:grid-cols-2">
        {specFieldsFor(vehicle, values).map(([name, label, ph]) => (
          <Field key={name} label={label} htmlFor={name}><Input id={name} name={name} defaultValue={values[name] ?? ""} placeholder={ph} /></Field>
        ))}
      </div>
      <Field label="Fonte das informações" htmlFor="source_reference" hint="Ex.: Manual do proprietário, etiqueta da porta, catálogo do fabricante da peça."><Textarea id="source_reference" name="source_reference" defaultValue={values.source_reference ?? ""} className="min-h-16" /></Field>
    </ActionForm>
  );
}

const errorOf = (r: unknown): string | null => (typeof r === "object" && r !== null && "error" in r && typeof r.error === "string" ? r.error : null);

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
          <span className={`inline-block size-5 rounded-full bg-white shadow transition ${on ? "translate-x-5" : "translate-x-0.5"}`} />
        </span>
      </button>
      {error && <div className="w-full"><FormError message={error} /></div>}
    </>
  );
}

export function DeadlineForm({ action, type, documents }: { action: Act; type: VehicleType; documents: { id: string; title: string }[] }) {
  const kinds = deadlineKindsFor(type);
  const water = isWatercraft(type);
  return (
    <ActionForm action={action} submitLabel="Cadastrar prazo">
      <Field label="Tipo" htmlFor="dl_kind" required>
        <Select id="dl_kind" name="kind" defaultValue={water ? "vessel_registration" : "licensing"}>
          {kinds.map((k) => <option key={k} value={k}>{DEADLINE_KIND_LABEL[k]}</option>)}
        </Select>
      </Field>
      <Field label="Nome (opcional)" htmlFor="dl_title" hint={`Ex.: ${water ? "Título da embarcação" : "Licenciamento 2027"}. Sem nome, usamos o tipo.`}><Input id="dl_title" name="title" maxLength={120} /></Field>
      <Field label="Vence em" htmlFor="dl_due" required hint={water ? "Use a data do documento. A Marinha pede a renovação do título 30 dias antes." : "Use a data do documento ou do calendário do Detran."}><Input id="dl_due" name="due_on" type="date" required /></Field>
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
  const btn = "inline-flex min-h-11 items-center rounded-[10px] px-3 text-sm font-semibold transition-colors";
  return (
    <div className="w-full">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Ações do prazo">
        <button type="button" aria-expanded={mode === "done"} onClick={() => setMode(mode === "done" ? "none" : "done")} className={`${btn} ${mode === "done" ? "bg-accent-500 text-brand-950" : "bg-accent-50 text-accent-700 hover:brightness-95"}`}>Concluir</button>
        <button type="button" aria-expanded={mode === "date"} onClick={() => setMode(mode === "date" ? "none" : "date")} className={`${btn} text-slate-600 hover:bg-slate-100`}>Corrigir data</button>
        <button type="button" aria-expanded={mode === "cancel"} onClick={() => setMode(mode === "cancel" ? "none" : "cancel")} className={`${btn} text-slate-600 hover:bg-slate-100`}>Cancelar</button>
      </div>
      {mode === "done" && (
        <ActionForm action={complete} submitLabel="Confirmar conclusão" variant="accent" className="mt-3 rounded-[10px] bg-slate-50 p-3">
          <Field label="Próximo vencimento (opcional)" htmlFor="next_due" hint="Informe para já criar o prazo do próximo período.">
            <Input id="next_due" name="next_due" type="date" min={dueOn} />
          </Field>
        </ActionForm>
      )}
      {mode === "date" && (
        <ActionForm action={reschedule} submitLabel="Salvar data" variant="secondary" className="mt-3 rounded-[10px] bg-slate-50 p-3">
          <Field label="Nova data" htmlFor="due_fix"><Input id="due_fix" name="due_on" type="date" required defaultValue={dueOn} /></Field>
        </ActionForm>
      )}
      {mode === "cancel" && (
        <ActionForm action={cancel} submitLabel="Cancelar prazo" variant="danger" className="mt-3 rounded-[10px] bg-red-50/50 p-3">
          <Field label="Motivo" htmlFor="dl_reason" hint="O prazo continua no histórico, marcado como cancelado."><Input id="dl_reason" name="reason" required minLength={5} /></Field>
        </ActionForm>
      )}
    </div>
  );
}

/** Começa no que o cadastro do veículo já diz; flex, híbrido e sem cadastro começam na gasolina. */
const FIRST_FILL: Partial<Record<FuelType, FillFuel>> = { ethanol: "ethanol", diesel: "diesel", cng: "cng", electric: "electric" };

export function FuelForm({ action, currentKm, today, type, vehicleFuel }: { action: Act; currentKm: number; today: string; type: VehicleType; vehicleFuel: FuelType | null }) {
  const [fuel, setFuel] = useState<FillFuel>((vehicleFuel && FIRST_FILL[vehicleFuel]) ?? "gasoline");
  const charge = fuel === "electric";
  const unit = FILL_FUEL_UNIT[fuel];
  return (
    <ActionForm action={action} submitLabel={charge ? "Registrar recarga" : "Registrar abastecimento"}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Data" htmlFor="f_date" required><Input id="f_date" name="filled_at" type="date" required defaultValue={today} max={today} /></Field>
        <Field name="km" label={isWatercraft(type) ? "Horas no painel" : "Km no painel"} htmlFor="f_km" required><Input id="f_km" name="km" inputMode="numeric" required placeholder={String(currentKm)} className="num" /></Field>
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
        <input type="checkbox" name="full_tank" defaultChecked className="size-5 accent-[var(--color-accent-500)]" /> {charge ? "Carreguei até 100%" : "Completei o tanque"}
      </label>
      <p className="-mt-2 text-[13px] text-slate-500">{charge ? "O consumo é calculado entre duas recargas completas. Recargas parciais entram na conta do trecho." : "O consumo é calculado entre dois tanques completos. Abastecimentos parciais entram na conta do trecho."}</p>
      <Field label={charge ? "Onde carregou (opcional)" : "Posto (opcional)"} htmlFor="f_station"><Input id="f_station" name="station" maxLength={120} /></Field>
    </ActionForm>
  );
}
