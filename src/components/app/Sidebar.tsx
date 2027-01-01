"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import {
  LayoutDashboard, Warehouse, Wrench, ScrollText, ChartColumn, Bell, CreditCard, Settings, ShieldCheck, Menu, X, LogOut,
  MapPin, CalendarClock, Users, Store, ClipboardList, Contact, Tags, UserCog, Building, House, CarFront, Inbox, MessageSquare, Tag, Truck, ShieldPlus, type LucideIcon,
} from "lucide-react";
import { clearDrafts } from "@/lib/chat-draft";
import { Logo } from "@/components/brand/Logo";
import { ThemeSwitch } from "@/components/theme/ThemeSwitch";
import { useDialogFocus } from "@/components/ui/useDialogFocus";
import { CommandPalette, type PaletteVehicle } from "./CommandPalette";

type NavItem = { href: string; label: string; icon: LucideIcon; exact?: boolean };
const NAV: NavItem[] = [
  { href: "/app", label: "Início", icon: LayoutDashboard, exact: true },
  { href: "/app/garagem", label: "Minha garagem", icon: Warehouse },
  { href: "/app/manutencoes", label: "Manutenções", icon: Wrench },
  { href: "/app/historico", label: "Histórico", icon: ScrollText },
  { href: "/app/oficinas", label: "Encontrar oficinas", icon: MapPin },
  { href: "/app/agendamentos", label: "Agendamentos e OS", icon: CalendarClock },
  { href: "/app/chat", label: "Conversas", icon: MessageSquare },
  { href: "/app/classificados", label: "Classificados", icon: Tag },
  { href: "/app/frota", label: "Frota", icon: Truck },
  { href: "/app/relatorios", label: "Relatórios", icon: ChartColumn },
  { href: "/app/notificacoes", label: "Alertas", icon: Bell },
  { href: "/app/conta", label: "Conta e membros", icon: Users },
  { href: "/app/assinatura", label: "Assinatura", icon: CreditCard },
  { href: "/app/configuracoes", label: "Configurações", icon: Settings },
];
const WORKSHOP_NAV: NavItem[] = [
  { href: "/app/oficina", label: "Painel da oficina", icon: Store, exact: true },
  { href: "/app/oficina/solicitacoes", label: "Solicitações", icon: Inbox },
  { href: "/app/oficina/agenda", label: "Agenda", icon: CalendarClock },
  { href: "/app/oficina/os", label: "Ordens de serviço", icon: ClipboardList },
  { href: "/app/oficina/conversas", label: "Conversas", icon: MessageSquare },
  { href: "/app/oficina/garantias", label: "Garantias", icon: ShieldPlus },
  { href: "/app/oficina/clientes", label: "Clientes", icon: Contact },
  { href: "/app/oficina/servicos", label: "Serviços e preços", icon: Tags },
  { href: "/app/oficina/relatorios", label: "Relatórios", icon: ChartColumn },
  { href: "/app/oficina/equipe", label: "Equipe", icon: UserCog },
  { href: "/app/oficina/perfil", label: "Dados da oficina", icon: Building },
];

/** Traz o item ativo para a vista e esmaece a borda enquanto houver itens escondidos acima ou abaixo. */
function trackList(el: HTMLUListElement | null) {
  if (!el) return;
  const fade = () => {
    const up = el.scrollTop > 4, down = el.scrollTop + el.clientHeight < el.scrollHeight - 4;
    el.style.maskImage = up || down ? `linear-gradient(to bottom, ${up ? "transparent, #000 36px" : "#000"}, ${down ? "#000 calc(100% - 36px), transparent" : "#000"})` : "";
  };
  const on = el.querySelector<HTMLElement>("[aria-current=page]");
  if (on) {
    const a = on.getBoundingClientRect(), b = el.getBoundingClientRect();
    if (b.height > 0 && (a.top < b.top + 36 || a.bottom > b.bottom - 36)) el.scrollTop += a.top - b.top - (b.height - a.height) / 2;
  }
  fade();
  el.addEventListener("scroll", fade, { passive: true });
  const ro = new ResizeObserver(fade);
  ro.observe(el);
  return () => { el.removeEventListener("scroll", fade); ro.disconnect(); };
}

export function Sidebar({ orgName, planName, unread, isStaff, workshopName, signOutAction, vehicles }: {
  orgName: string; planName: string; unread: number; isStaff: boolean; workshopName: string | null; signOutAction: () => Promise<void>; vehicles: PaletteVehicle[];
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const drawer = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  useDialogFocus(open, drawer, { onClose: () => setOpen(false), opener: more });
  const active = (href: string, exact?: boolean) => (exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`) || (href === "/app/garagem" && pathname.startsWith("/app/veiculos")));

  const item = ({ href, label, icon: Icon, exact }: NavItem) => {
    const isActive = active(href, exact);
    return (
      <li key={href}>
        <Link href={href} onClick={() => setOpen(false)} aria-current={isActive ? "page" : undefined}
          className={`relative flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm transition-colors lg:pointer-fine:min-h-9 duration-200 ${isActive ? "bg-[#2ec4b6]/[0.16] font-semibold text-white" : "text-white/70 hover:bg-white/[0.06] hover:text-white"}`}>
          {isActive && <span aria-hidden className="absolute top-1/2 -left-3 h-5 w-1 -translate-y-1/2 rounded-r-full bg-[#2ec4b6]" />}
          <Icon className={`size-[18px] transition-colors ${isActive ? "text-[#2ec4b6]" : ""}`} aria-hidden />
          <span className="flex-1">{label}</span>
          {href === "/app/notificacoes" && unread > 0 && (
            <span className="num rounded-full bg-[#2ec4b6] px-1.5 text-[11px] font-semibold text-[#0e1a2b]">{unread > 99 ? "99+" : unread}</span>
          )}
        </Link>
      </li>
    );
  };

  const nav = (
    <nav className="flex h-full flex-col overflow-hidden" aria-label="Menu principal">
      <div className="px-5 pt-5 pb-4"><Link href="/app" onClick={() => setOpen(false)} className="inline-flex min-h-11 items-center"><Logo light /></Link></div>
      <Link href="/app/conta" onClick={() => setOpen(false)} className="mx-3 mb-3 block shrink-0 rounded-xl px-3 py-2.5 ring-1 ring-white/10 transition-colors hover:bg-white/[0.06]" title="Trocar de conta ou gerenciar membros">
        <div className="truncate text-sm font-medium text-white">{orgName}</div>
        <div className="text-xs text-white/60">Plano {planName} · trocar conta</div>
      </Link>
      <ul ref={(el) => trackList(el)} className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain px-3 pb-3 [scrollbar-color:rgba(255,255,255,.25)_transparent] [scrollbar-width:thin]">
        {NAV.map(item)}
        <li className="truncate px-3 pt-5 pb-1.5 text-xs font-medium text-white/60">{workshopName ?? "Para oficinas"}</li>
        {workshopName ? WORKSHOP_NAV.map(item) : item({ href: "/app/oficina/cadastro", label: "Cadastrar minha oficina", icon: Store })}
        {isStaff && (
          <li className="pt-3">
            <Link href="/admin" className="flex min-h-11 lg:pointer-fine:min-h-9 items-center gap-3 rounded-xl px-3 text-sm text-white/70 hover:bg-white/5 hover:text-white">
              <ShieldCheck className="size-[18px]" aria-hidden /> EasyCARe Admin
            </Link>
          </li>
        )}
      </ul>
      <div className="shrink-0 border-t border-white/[0.08] px-3 pt-3 pb-1">
        <ThemeSwitch />
      </div>
      <form action={signOutAction} onSubmit={clearDrafts} className="shrink-0 px-3 pb-2">
        <button className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm text-white/60 hover:bg-white/5 hover:text-white">
          <LogOut className="size-[18px]" aria-hidden /> Sair
        </button>
      </form>
    </nav>
  );

  // Com barra no fim: "/app/oficinas" é a busca do proprietário, não o painel da oficina.
  const inWorkshop = (pathname === "/app/oficina" || pathname.startsWith("/app/oficina/")) && !!workshopName;
  const TABS: NavItem[] = inWorkshop
    ? [
        { href: "/app/oficina", label: "Painel", icon: Store, exact: true },
        { href: "/app/oficina/solicitacoes", label: "Pedidos", icon: Inbox },
        { href: "/app/oficina/agenda", label: "Agenda", icon: CalendarClock },
        { href: "/app/oficina/os", label: "Serviços", icon: ClipboardList },
      ]
    : [
        { href: "/app", label: "Início", icon: House, exact: true },
        { href: "/app/garagem", label: "Veículos", icon: CarFront },
        { href: "/app/historico", label: "Histórico", icon: ScrollText },
        { href: "/app/notificacoes", label: "Alertas", icon: Bell },
      ];

  // Tela fora dos quatro atalhos: o destaque fica em "Mais", onde ela está.
  const inMore = !TABS.some((t) => active(t.href, t.exact));

  return (
    <>
      <header className="no-print sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-slate-200/70 bg-surface/85 px-4 backdrop-blur-md lg:hidden">
        <Link href="/app" className="mr-auto inline-flex min-h-11 items-center"><Logo /></Link>
        <CommandPalette vehicles={vehicles} hasWorkshop={!!workshopName} variant="icon" />
        <Link href="/app/notificacoes" aria-label={unread > 0 ? `Alertas, ${unread} não lidos` : "Alertas"}
          className="relative grid size-11 place-items-center rounded-[14px] border border-slate-200 bg-panel text-ink">
          <Bell className="size-5" aria-hidden />
          {unread > 0 && <span aria-hidden className="absolute top-2.5 right-2.5 size-2.5 rounded-full border-2 border-panel bg-accent-500" />}
        </Link>
      </header>
      <aside className="no-print fixed inset-y-0 left-0 z-20 hidden w-64 bg-rail lg:block">{nav}</aside>

      {/* Menu inferior no celular: 4 atalhos + "Mais" abre o menu completo. */}
      <nav aria-label="Atalhos" className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 gap-1 border-t border-slate-200 bg-panel/95 px-2 pt-2 pb-[max(10px,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden">
        {TABS.map(({ href, label, icon: Icon, exact }) => {
          const on = active(href, exact);
          return (
            <Link key={href} href={href} aria-current={on ? "page" : undefined}
              className={`relative flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-[14px] text-[11px] font-semibold transition-colors duration-200 ${on ? "bg-accent-50 text-ink" : "text-slate-500 hover:text-ink"}`}>
              <Icon className={`size-[22px] ${on ? "text-brand-700 dark:text-accent-500" : ""}`} aria-hidden strokeWidth={on ? 2.3 : 1.9} />
              {label}
              {href === "/app/notificacoes" && unread > 0 && (
                <span className="num absolute top-1 right-[calc(50%-20px)] min-w-4 rounded-full bg-accent-500 px-1 text-center text-[10px] leading-4 font-bold text-brand-950">{unread > 99 ? "99+" : unread}</span>
              )}
            </Link>
          );
        })}
        <button ref={more} type="button" onClick={() => setOpen(true)} aria-expanded={open} aria-haspopup="dialog"
          className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-[14px] text-[11px] font-semibold transition-colors duration-200 ${inMore ? "bg-accent-50 text-ink" : "text-slate-500 hover:text-ink"}`}>
          <Menu className={`size-[22px] ${inMore ? "text-brand-700 dark:text-accent-500" : ""}`} aria-hidden strokeWidth={inMore ? 2.3 : 1.9} /> Mais
        </button>
      </nav>

      {open && (
        <div ref={drawer} className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu completo">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-72 animate-[drawer-in_.35s_var(--ease-out-soft)_both] bg-rail">
            <button type="button" onClick={() => setOpen(false)} className="absolute top-3 right-3 grid size-11 place-items-center text-white" aria-label="Fechar menu"><X className="size-5" /></button>
            {nav}
          </div>
        </div>
      )}
    </>
  );
}
