"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { CornerDownLeft, Search, X } from "lucide-react";
import { useDialogFocus } from "@/components/ui/useDialogFocus";
import { formatPlate } from "@/lib/format";

export type PaletteVehicle = { id: string; name: string; plate: string | null; hull?: boolean };
type Cmd = { id: string; label: string; hint: string; href: string; keywords?: string };

const BASE: Cmd[] = [
  { id: "home", label: "Início", hint: "Tela", href: "/app" },
  { id: "garage", label: "Minha garagem", hint: "Tela", href: "/app/garagem" },
  { id: "new", label: "Cadastrar veículo", hint: "Ação", href: "/app/veiculos/novo", keywords: "novo adicionar carro moto" },
  { id: "maint", label: "Manutenções", hint: "Tela", href: "/app/manutencoes", keywords: "plano vencidas próximas" },
  { id: "hist", label: "Histórico", hint: "Tela", href: "/app/historico" },
  { id: "find", label: "Encontrar oficinas", hint: "Tela", href: "/app/oficinas", keywords: "mecânico agendar" },
  { id: "appt", label: "Agendamentos e OS", hint: "Tela", href: "/app/agendamentos", keywords: "orçamento ordem de serviço aprovar" },
  { id: "rep", label: "Relatórios", hint: "Tela", href: "/app/relatorios", keywords: "gastos custos" },
  { id: "notif", label: "Alertas", hint: "Tela", href: "/app/notificacoes" },
  { id: "acc", label: "Conta e membros", hint: "Tela", href: "/app/conta", keywords: "convidar família frota" },
  { id: "sub", label: "Assinatura", hint: "Tela", href: "/app/assinatura", keywords: "plano pagamento" },
  { id: "cfg", label: "Configurações", hint: "Tela", href: "/app/configuracoes", keywords: "senha segurança mfa" },
  { id: "a11y", label: "Acessibilidade", hint: "Tela", href: "/app/configuracoes#acessibilidade", keywords: "texto maior letra contraste movimento" },
];
const WORKSHOP: Cmd[] = [
  { id: "ws", label: "Painel da oficina", hint: "Oficina", href: "/app/oficina" },
  { id: "ws-os", label: "Ordens de serviço", hint: "Oficina", href: "/app/oficina/os" },
  { id: "ws-new", label: "Abrir nova OS", hint: "Oficina", href: "/app/oficina/os/nova" },
  { id: "ws-ag", label: "Agenda da oficina", hint: "Oficina", href: "/app/oficina/agenda" },
  { id: "ws-rep", label: "Relatórios da oficina", hint: "Oficina", href: "/app/oficina/relatorios", keywords: "faturamento ticket" },
  { id: "ws-part", label: "Estoque de peças", hint: "Oficina", href: "/app/oficina/pecas", keywords: "peça estoque prateleira repor" },
  { id: "ws-pay", label: "Recebimentos da oficina", hint: "Oficina", href: "/app/oficina/recebimentos", keywords: "pagamento receber dinheiro caixa pix" },
];

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Busca rápida (Ctrl K / ⌘ K): telas, ações e veículos da conta. */
export function CommandPalette({ vehicles, hasWorkshop, variant = "bar" }: { vehicles: PaletteVehicle[]; hasWorkshop: boolean; variant?: "bar" | "icon" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  const all = useMemo<Cmd[]>(() => [
    ...vehicles.map((v) => ({ id: `v-${v.id}`, label: v.name, hint: v.plate ? v.hull ? `Inscrição ${v.plate}` : formatPlate(v.plate) : "Veículo", href: `/app/veiculos/${v.id}`, keywords: v.plate ?? "" })),
    ...BASE,
    ...(hasWorkshop ? WORKSHOP : []),
  ], [vehicles, hasWorkshop]);
  const list = useMemo(() => {
    const t = norm(q.trim());
    return t ? all.filter((c) => norm(`${c.label} ${c.hint} ${c.keywords ?? ""}`).includes(t)) : all;
  }, [all, q]);

  const show = useCallback(() => { setQ(""); setSel(0); setOpen(true); }, []);
  const close = useCallback(() => { setOpen(false); }, []);

  useEffect(() => {
    if (variant !== "bar") return; // só uma instância escuta o atalho
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); if (open) close(); else show(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, show, close, variant]);
  useDialogFocus(open, dialog, { onClose: close, first: input, opener });
  // As setas movem a escolha sem mover o foco: a linha escolhida precisa aparecer.
  useEffect(() => { if (open) dialog.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" }); }, [open, sel]);

  const run = (c: Cmd | undefined) => { if (!c) return; setOpen(false); router.push(c.href); };

  return (
    <>
      {variant === "bar" ? (
        <button ref={opener} type="button" onClick={show} className="group flex min-h-11 w-full max-w-md items-center gap-2.5 rounded-[10px] bg-slate-50 px-3.5 text-[15px] text-slate-600 ring-1 ring-slate-200 ring-inset transition hover:ring-slate-400">
          <Search className="size-4" aria-hidden />
          <span className="flex-1 text-left">Buscar placa, tela ou ação</span>
          <kbd className="num rounded-md px-1.5 py-0.5 text-[11px] ring-1 ring-slate-200">Ctrl K</kbd>
        </button>
      ) : (
        <button ref={opener} type="button" onClick={show} aria-label="Buscar" className="grid size-11 place-items-center rounded-[10px] text-ink hover:bg-slate-100"><Search className="size-[22px]" aria-hidden /></button>
      )}
      {open && createPortal(
        <div className="fixed inset-0 z-50 bg-black/50 px-4 pt-[12vh]" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
          <div ref={dialog} role="dialog" aria-modal="true" aria-label="Busca rápida" className="mx-auto w-full max-w-xl animate-pop overflow-hidden rounded-xl bg-panel shadow-[0_30px_80px_-20px_rgba(0,0,0,.6)] ring-1 ring-slate-200">
            <div className="flex items-center gap-3 border-b border-slate-200 pr-1.5 pl-4">
              <Search className="size-5 text-slate-400" aria-hidden />
              <input ref={input} value={q} aria-label="Buscar" placeholder="Buscar placa, tela ou ação"
                role="combobox" aria-expanded="true" aria-controls="cmd-list" aria-activedescendant={list[sel] ? `cmd-${list[sel].id}` : undefined}
                onChange={(e) => { setQ(e.target.value); setSel(0); }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(list.length - 1, s + 1)); }
                  else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
                  else if (e.key === "Enter") { e.preventDefault(); run(list[sel]); }
                }}
                className="min-h-14 min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-slate-500" />
              <button type="button" onClick={close} aria-label="Fechar busca" className="grid size-11 shrink-0 place-items-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-ink"><X className="size-5" aria-hidden /></button>
            </div>
            <ul id="cmd-list" role="listbox" className="max-h-[50vh] overflow-y-auto p-2">
              {list.length === 0 && <li className="px-3 py-6 text-center text-sm text-slate-500">Nada encontrado para “{q}”.</li>}
              {list.map((c, i) => (
                <li key={c.id} id={`cmd-${c.id}`} role="option" aria-selected={i === sel}>
                  <button type="button" tabIndex={-1} onMouseEnter={() => setSel(i)} onClick={() => run(c)}
                    className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm transition-colors ${i === sel ? "bg-slate-100" : ""}`}>
                    <span className="flex-1 font-medium">{c.label}</span>
                    <span className={`text-[13px] text-slate-500 ${c.id.startsWith("v-") ? "num" : ""}`}>{c.hint}</span>
                    {i === sel && <CornerDownLeft className="size-3.5 text-slate-400" aria-hidden />}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
