"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import {
  Gauge, Warehouse, Wrench, ScrollText, ChartColumn, Bell, CreditCard, Settings, ShieldCheck, Menu, X, LogOut, ChevronsUpDown, Plus,
  MapPin, CalendarClock, Users, Store, ClipboardList, Contact, Tags, UserCog, Building, House, CarFront, Inbox, MessageSquare, Tag, Truck, ShieldPlus, type LucideIcon,
} from "lucide-react";
import { clearDrafts } from "@/lib/chat-draft";
import { Logo } from "@/components/brand/Logo";
import { ThemeSwitch } from "@/components/theme/ThemeSwitch";
import { useDialogFocus } from "@/components/ui/useDialogFocus";
import { CommandPalette, type PaletteVehicle } from "./CommandPalette";
import { openQuick } from "./quick-event";

type NavItem = { href: string; label: string; icon: LucideIcon; exact?: boolean };
type NavGroup = { title: string; items: NavItem[] };
const GARAGE: NavGroup[] = [
  { title: "Veículos", items: [
    { href: "/app", label: "Início", icon: House, exact: true },
    { href: "/app/garagem", label: "Minha garagem", icon: Warehouse },
    { href: "/app/manutencoes", label: "Manutenções", icon: Wrench },
    { href: "/app/historico", label: "Histórico", icon: ScrollText },
    { href: "/app/notificacoes", label: "Alertas", icon: Bell },
  ] },
  { title: "Oficina e conversas", items: [
    { href: "/app/oficinas", label: "Encontrar oficinas", icon: MapPin },
    { href: "/app/agendamentos", label: "Agendamentos e OS", icon: CalendarClock },
    { href: "/app/chat", label: "Conversas", icon: MessageSquare },
  ] },
  { title: "Gestão", items: [
    { href: "/app/relatorios", label: "Relatórios", icon: ChartColumn },
    { href: "/app/frota", label: "Frota", icon: Truck },
    { href: "/app/classificados", label: "Classificados", icon: Tag },
  ] },
];
const WORKSHOP: NavGroup[] = [
  { title: "Dia a dia", items: [
    { href: "/app/oficina", label: "Painel da oficina", icon: Gauge, exact: true },
    { href: "/app/oficina/solicitacoes", label: "Solicitações", icon: Inbox },
    { href: "/app/oficina/agenda", label: "Agenda", icon: CalendarClock },
    { href: "/app/oficina/os", label: "Ordens de serviço", icon: ClipboardList },
    { href: "/app/oficina/conversas", label: "Conversas", icon: MessageSquare },
  ] },
  { title: "Relacionamento", items: [
    { href: "/app/oficina/clientes", label: "Clientes", icon: Contact },
    { href: "/app/oficina/garantias", label: "Garantias", icon: ShieldPlus },
  ] },
  { title: "Negócio", items: [
    { href: "/app/oficina/servicos", label: "Serviços e preços", icon: Tags },
    { href: "/app/oficina/relatorios", label: "Relatórios", icon: ChartColumn },
    { href: "/app/oficina/equipe", label: "Equipe", icon: UserCog },
    { href: "/app/oficina/perfil", label: "Dados da oficina", icon: Building },
  ] },
];
const ACCOUNT: NavItem[] = [
  { href: "/app/conta", label: "Conta e membros", icon: Users },
  { href: "/app/assinatura", label: "Assinatura", icon: CreditCard },
  { href: "/app/configuracoes", label: "Configurações", icon: Settings },
];

/** Traz o item ativo para a vista e esmaece a borda enquanto houver itens escondidos acima ou abaixo. */
function trackList(el: HTMLDivElement | null) {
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

export function Sidebar({ orgName, planName, unread, isStaff, workshopName, signOutAction, vehicles, canLog }: {
  orgName: string; planName: string; unread: number; isStaff: boolean; workshopName: string | null; signOutAction: () => Promise<void>; vehicles: PaletteVehicle[]; canLog: boolean;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const drawer = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const account = useRef<HTMLDivElement>(null);
  useDialogFocus(open, drawer, { onClose: () => setOpen(false), opener: more });
  const active = (href: string, exact?: boolean) => (exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`) || (href === "/app/garagem" && pathname.startsWith("/app/veiculos")));
  // Com barra no fim: "/app/oficinas" é a busca do proprietário, não o painel da oficina.
  const inWorkshop = (pathname === "/app/oficina" || pathname.startsWith("/app/oficina/")) && !!workshopName;
  const leave = () => { setOpen(false); account.current?.hidePopover(); };

  const item = ({ href, label, icon: Icon, exact }: NavItem) => {
    const isActive = active(href, exact);
    return (
      <li key={href}>
        <Link href={href} onClick={leave} aria-current={isActive ? "page" : undefined}
          className={`flex min-h-11 items-center gap-3 rounded-[10px] px-3 text-[15px] transition-colors lg:pointer-fine:min-h-9 ${isActive ? "bg-white font-semibold text-[#0e1a2b]" : "text-white/75 hover:bg-white/[0.08] hover:text-white"}`}>
          <Icon className="size-[18px] shrink-0" aria-hidden />
          <span className="flex-1">{label}</span>
          {href === "/app/notificacoes" && unread > 0 && (
            <span className="num rounded-md bg-[#2ec4b6] px-1.5 text-[13px] font-bold text-[#0e1a2b]">{unread > 99 ? "99+" : unread}</span>
          )}
        </Link>
      </li>
    );
  };
  const mode = (href: string, label: string, on: boolean) => (
    <Link href={href} onClick={leave} aria-current={on ? "true" : undefined}
      className={`flex min-h-11 items-center justify-center rounded-lg px-2 text-[15px] transition-colors lg:pointer-fine:min-h-9 ${on ? "bg-[#2ec4b6] font-semibold text-[#0e1a2b]" : "text-white/75 hover:text-white"}`}>{label}</Link>
  );
  const accountLinks = (
    <>
      <ul className="space-y-0.5">
        {ACCOUNT.map(item)}
        {!workshopName && item({ href: "/app/oficina/cadastro", label: "Cadastrar minha oficina", icon: Store })}
        {isStaff && item({ href: "/admin", label: "EasyCARe Admin", icon: ShieldCheck })}
      </ul>
      <div className="my-2"><ThemeSwitch /></div>
      <form action={signOutAction} onSubmit={clearDrafts}>
        <button className="flex min-h-11 w-full items-center gap-3 rounded-[10px] px-3 text-[15px] text-white/75 hover:bg-white/[0.08] hover:text-white">
          <LogOut className="size-[18px]" aria-hidden /> Sair
        </button>
      </form>
    </>
  );

  const nav = (phone: boolean) => (
    <nav className="flex h-full flex-col overflow-hidden" aria-label="Menu principal">
      <div className="px-5 pt-4 pb-3"><Link href="/app" onClick={leave} className="inline-flex min-h-11 items-center"><Logo light /></Link></div>
      {workshopName && (
        <div className="mx-3 mb-3 grid shrink-0 grid-cols-2 gap-1 rounded-[10px] bg-white/[0.08] p-1" role="group" aria-label="Área do app">
          {mode("/app", "Garagem", !inWorkshop)}{mode("/app/oficina", "Oficina", inWorkshop)}
        </div>
      )}
      <div ref={trackList} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4 [scrollbar-color:rgba(255,255,255,.25)_transparent] [scrollbar-width:thin]">
        {inWorkshop && <p className="truncate px-3 pt-1 text-[15px] font-semibold text-white">{workshopName}</p>}
        {(inWorkshop ? WORKSHOP : GARAGE).map((g) => (
          <div key={g.title} className="pt-3">
            <p className="px-3 pb-1 text-[13px] text-white/60">{g.title}</p>
            <ul className="space-y-0.5">{g.items.map(item)}</ul>
          </div>
        ))}
        {phone && <div className="pt-3"><p className="px-3 pb-1 text-[13px] text-white/60">{orgName}, plano {planName}</p>{accountLinks}</div>}
      </div>
      {!phone && (
        <div className="shrink-0 border-t border-white/10 p-3">
          <button type="button" popoverTarget="menu-conta" 
            className={`flex min-h-12 w-full items-center gap-3 rounded-[10px] px-2 text-left text-white transition-colors hover:bg-white/[0.08] ${ACCOUNT.some((a) => active(a.href)) ? "bg-white/[0.12]" : ""}`}>
            <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#7cc4f5] font-display text-lg font-bold text-[#0e1a2b]">{orgName.trim().charAt(0).toUpperCase() || "E"}</span>
            <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{orgName}</span><span className="block text-[13px] text-white/65">Plano {planName}</span><span className="sr-only"> Menu da conta</span></span>
            <ChevronsUpDown className="size-4 shrink-0 text-white/60" aria-hidden />
          </button>
          <div ref={account} id="menu-conta" popover="auto" className="fixed inset-auto bottom-[76px] left-3 m-0 w-72 rounded-xl border border-white/15 bg-[#14233b] p-2 text-white shadow-[0_24px_60px_-16px_rgba(0,0,0,.7)]">{accountLinks}</div>
        </div>
      )}
    </nav>
  );

  const TABS: NavItem[] = inWorkshop
    ? [
        { href: "/app/oficina", label: "Painel", icon: Gauge, exact: true },
        { href: "/app/oficina/agenda", label: "Agenda", icon: CalendarClock },
        { href: "/app/oficina/os", label: "Serviços", icon: ClipboardList },
      ]
    : [
        { href: "/app", label: "Início", icon: House, exact: true },
        { href: "/app/garagem", label: "Veículos", icon: CarFront },
        { href: "/app/notificacoes", label: "Alertas", icon: Bell },
      ];
  // Tela fora dos atalhos: o destaque fica em "Mais", onde ela está.
  const inMore = !TABS.some((t) => active(t.href, t.exact));
  const tabClass = (on: boolean) => `relative flex min-h-[54px] flex-col items-center justify-center gap-0.5 text-[13px] font-medium transition-colors ${on ? "text-ink" : "text-slate-600 hover:text-ink"}`;
  const mark = <span aria-hidden className="absolute inset-x-4 top-0 h-[3px] rounded-b-full bg-accent-500" />;
  const tab = ({ href, label, icon: Icon, exact }: NavItem) => {
    const on = active(href, exact);
    return (
      <Link key={href} href={href} aria-current={on ? "page" : undefined} className={tabClass(on)}>
        {on && mark}
        <Icon className="size-[22px]" aria-hidden strokeWidth={on ? 2.4 : 1.8} />
        {label}
        {href === "/app/notificacoes" && unread > 0 && (
          <span className="num absolute top-1.5 right-[calc(50%-22px)] min-w-4 rounded-md bg-accent-500 px-1 text-center text-[11px] leading-4 font-bold text-brand-950">{unread > 99 ? "99+" : unread}</span>
        )}
      </Link>
    );
  };
  const plus = "mx-auto grid size-12 place-items-center self-center rounded-xl bg-brand-600 text-white transition active:scale-95";

  return (
    <>
      <header className="no-print sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-slate-200 bg-panel px-4 lg:hidden">
        <Link href="/app" className="mr-auto inline-flex min-h-11 items-center"><Logo /></Link>
        <CommandPalette vehicles={vehicles} hasWorkshop={!!workshopName} variant="icon" />
        <Link href="/app/notificacoes" aria-label={unread > 0 ? `Alertas, ${unread} não lidos` : "Alertas"}
          className="relative grid size-11 place-items-center rounded-[10px] text-ink hover:bg-slate-100">
          <Bell className="size-[22px]" aria-hidden />
          {unread > 0 && <span aria-hidden className="absolute top-2 right-2 size-2.5 rounded-full border-2 border-panel bg-accent-500" />}
        </Link>
      </header>
      <aside className="no-print fixed inset-y-0 left-0 z-20 hidden w-64 bg-rail lg:block">{nav(false)}</aside>

      {/* Menu inferior no celular: atalhos, o registro rápido no meio e "Mais" com o menu completo. */}
      <nav aria-label="Atalhos" className={`no-print fixed inset-x-0 bottom-0 z-30 grid border-t border-slate-200 bg-panel px-1 pb-[max(6px,env(safe-area-inset-bottom))] lg:hidden ${inWorkshop || canLog ? "grid-cols-5" : "grid-cols-4"}`}>
        {TABS.slice(0, 2).map(tab)}
        {inWorkshop
          ? <Link href="/app/oficina/os/nova" aria-label="Abrir ordem de serviço" className={plus}><Plus className="size-6" aria-hidden /></Link>
          : canLog && <button type="button" onClick={() => openQuick()} aria-haspopup="dialog" aria-label="Novo registro" className={plus}><Plus className="size-6" aria-hidden /></button>}
        {TABS.slice(2).map(tab)}
        <button ref={more} type="button" onClick={() => setOpen(true)} aria-expanded={open} aria-haspopup="dialog" className={tabClass(inMore)}>
          {inMore && mark}
          <Menu className="size-[22px]" aria-hidden strokeWidth={inMore ? 2.4 : 1.8} /> Mais
        </button>
      </nav>

      {open && (
        <div ref={drawer} className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu completo">
          <div className="absolute inset-0 bg-[#070d18]/60" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-[min(320px,88vw)] animate-[drawer-in_.28s_var(--ease-out-soft)_both] bg-rail">
            <button type="button" onClick={() => setOpen(false)} className="absolute top-3 right-3 z-10 grid size-11 place-items-center text-white" aria-label="Fechar menu"><X className="size-5" /></button>
            {nav(true)}
          </div>
        </div>
      )}
    </>
  );
}
