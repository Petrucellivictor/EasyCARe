"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CalendarClock, ChevronRight, ClipboardCheck, FileClock, Fuel, Wrench, X } from "lucide-react";
import { ActionForm } from "@/components/ui/ActionForm";
import { Field, Input, Select } from "@/components/ui/form";
import { useDialogFocus } from "@/components/ui/useDialogFocus";
import { addOdometerReading } from "@/app/app/veiculos/actions";
import { formatPlate } from "@/lib/format";
import { formatUsage, usageCopy } from "@/lib/usage";
import { QUICK_EVENT, type QuickVehicle } from "./quick-event";

const LINKS = [
  { to: (id: string) => `/app/veiculos/${id}/registrar`, label: "Registrar manutenção", hint: "Serviço feito, peças e nota", icon: Wrench },
  { to: (id: string) => `/app/veiculos/${id}?aba=abastecimentos`, label: "Abastecimento", hint: "Litros ou kWh, valor e consumo", icon: Fuel },
  { to: (id: string) => `/app/veiculos/${id}/checklist`, label: "Checklist", hint: "Antes de sair", icon: ClipboardCheck },
  { to: (id: string) => `/app/veiculos/${id}?aba=prazos`, label: "Prazos do veículo", hint: "Documentos, impostos e seguro", icon: FileClock },
  { to: () => "/app/oficinas", label: "Agendar em oficina", hint: "Encontrar e pedir horário", icon: CalendarClock },
] as const;

/**
 * Registro rápido: atualiza a quilometragem sem sair da tela e leva aos outros registros do veículo escolhido.
 * `vehicles`: só os que a pessoa registra na conta em uso. `null`: a lista não carregou. Veículo que a página conhece e a
 * lista não tem (outra conta) entra inteiro pelo evento. Sem saber qual é, o painel pergunta: nunca escolhe por conta própria.
 */
export function QuickLog({ vehicles: list, canAdd }: { vehicles: QuickVehicle[] | null; canAdd: boolean }) {
  const pathname = usePathname();
  const here = /^\/app\/veiculos\/([0-9a-f-]{36})/.exec(pathname)?.[1];
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState<QuickVehicle>();
  const [picked, setPicked] = useState<string>();
  const dialog = useRef<HTMLDivElement>(null);
  const km = useRef<HTMLInputElement>(null);
  const [kmId, pickId] = ["registro_km", "registro_veiculo"];
  useEffect(() => {
    const show = (e: Event) => { const vehicle = (e as CustomEvent<QuickVehicle | undefined>).detail; setAsked(vehicle ?? undefined); setPicked(vehicle?.id); setOpen(true); };
    window.addEventListener(QUICK_EVENT, show);
    return () => window.removeEventListener(QUICK_EVENT, show);
  }, []);
  const close = () => setOpen(false);
  useDialogFocus(open, dialog, { onClose: close, first: km });
  if (!open) return null;
  const own = list ?? [];
  const vehicles = asked && !own.some((x) => x.id === asked.id) ? [asked, ...own] : own;
  const wanted = picked ?? here;
  const v = vehicles.find((x) => x.id === wanted) ?? (wanted === undefined && vehicles.length === 1 ? vehicles[0] : undefined);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#070d18]/60 sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="registro-titulo" className="max-h-[92dvh] w-full max-w-lg sheet-in overflow-y-auto rounded-t-2xl bg-panel pb-[env(safe-area-inset-bottom)] sm:rounded-2xl">
        <div className="flex items-center justify-between gap-3 py-2 pr-2 pl-5 sm:pl-6">
          <h2 id="registro-titulo" className="text-2xl font-bold">Novo registro</h2>
          <button type="button" onClick={close} aria-label="Fechar registro" className="grid size-11 place-items-center rounded-[10px] text-slate-600 hover:bg-slate-100 hover:text-ink"><X className="size-5" aria-hidden /></button>
        </div>
        {vehicles.length > 0 ? (
          <>
            <div className="space-y-4 px-5 pb-5 sm:px-6">
              {(vehicles.length > 1 || !v) && (
                <Field label="Veículo" htmlFor={pickId}>
                  <Select id={pickId} value={v?.id ?? ""} onChange={(e) => setPicked(e.target.value)}>
                    {!v && <option value="" disabled>Escolha o veículo</option>}
                    {vehicles.map((x) => <option key={x.id} value={x.id}>{x.name}{x.plate ? `, ${formatPlate(x.plate)}` : ""}</option>)}
                  </Select>
                </Field>
              )}
              {v && <ActionForm key={v.id} action={(s, f) => addOdometerReading(v.id, s, f)} submitLabel={usageCopy(v.type).save} pendingText="Recalculando…" submitClassName="w-full">
                <Field label={vehicles.length > 1 ? usageCopy(v.type).panel : `${usageCopy(v.type).panel} do ${v.name}`} htmlFor={kmId} name="km" hint={v.km != null ? `Último registro: ${formatUsage(v.km, v.type)}` : undefined}>
                  <Input ref={km} id={kmId} name="km" inputMode="numeric" autoComplete="off" required className="num min-h-16 text-[34px]! font-bold" placeholder={v.km != null ? v.km.toLocaleString("pt-BR") : "0"} />
                </Field>
              </ActionForm>}
            </div>
            {v && <ul className="divide-y divide-slate-200 border-t border-slate-200">
              {LINKS.map(({ to, label, hint, icon: Icon }) => (
                <li key={label}>
                  <Link href={to(v.id)} onClick={close} className="flex min-h-14 items-center gap-4 px-5 py-2 transition-colors hover:bg-slate-50 focus-visible:-outline-offset-2 sm:px-6">
                    <Icon className="size-5 shrink-0 text-brand-700" aria-hidden />
                    <span className="min-w-0 flex-1"><span className="block font-semibold">{label}</span><span className="block text-sm text-slate-600">{hint}</span></span>
                    <ChevronRight className="size-4 shrink-0 text-slate-500" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>}
          </>
        ) : (
          <div className="px-5 pb-6 sm:px-6">
            <p className="text-slate-600">{!list ? "Não foi possível carregar os veículos. Recarregue a página e tente de novo." : canAdd ? "Os registros ficam ligados a um veículo. Cadastre o primeiro para começar." : "Nenhum veículo desta conta está com você. Peça ao gestor da conta para colocar você como motorista."}</p>
            {list && canAdd && <Link href="/app/veiculos/novo" onClick={close} className="mt-4 inline-flex min-h-11 items-center rounded-[10px] bg-brand-600 px-4 font-semibold text-white">Cadastrar veículo</Link>}
          </div>
        )}
      </div>
    </div>
  );
}
