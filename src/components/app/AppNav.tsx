"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import {
  Bell, Building, CalendarClock, ChartColumn, ClipboardList, Contact, CreditCard, Gauge, House, Inbox, LayoutGrid, LogOut, MapPin, MessageSquare, Plus, ScrollText, Settings,
  ShieldCheck, ShieldPlus, Store, Tag, Tags, Truck, UserCog, Users, Warehouse, Wrench, X, type LucideIcon,
} from "lucide-react";
import { clearDrafts } from "@/lib/chat-draft";
import { Logo } from "@/components/brand/Logo";
import { ThemeSwitch } from "@/components/theme/ThemeSwitch";
import { useDialogFocus } from "@/components/ui/useDialogFocus";
import { CommandPalette, type PaletteVehicle } from "./CommandPalette";
import { openQuick } from "./quick-event";

type NavItem = { href: string; label: string; short?: string; icon: LucideIcon; exact?: boolean };
type NavGroup = { title: string; items: NavItem[] };
const HOME: NavItem = { href: "/app", label: "Início", icon: House, exact: true };
const GARAGE_ITEM: NavItem = { href: "/app/garagem", label: "Minha garagem", short: "Garagem", icon: Warehouse };
const MAINTENANCE: NavItem = { href: "/app/manutencoes", label: "Manutenções", icon: Wrench };
const HISTORY: NavItem = { href: "/app/historico", label: "Histórico", icon: ScrollText };
const ALERTS: NavItem = { href: "/app/notificacoes", label: "Alertas", icon: Bell };
const BOOKINGS: NavItem = { href: "/app/agendamentos", label: "Agendamentos e OS", short: "Agendamentos", icon: CalendarClock };
const GARAGE: NavGroup[] = [
  { title: "Veículos", items: [HOME, GARAGE_ITEM, MAINTENANCE, HISTORY, ALERTS] },
  { title: "Oficina e conversas", items: [{ href: "/app/oficinas", label: "Encontrar oficinas", icon: MapPin }, BOOKINGS, { href: "/app/chat", label: "Conversas", icon: MessageSquare }] },
  { title: "Gestão", items: [{ href: "/app/relatorios", label: "Relatórios", icon: ChartColumn }, { href: "/app/frota", label: "Frota", icon: Truck }, { href: "/app/classificados", label: "Classificados", icon: Tag }] },
];
const DESK: NavItem = { href: "/app/oficina", label: "Painel da oficina", short: "Painel", icon: Gauge, exact: true };
const REQUESTS: NavItem = { href: "/app/oficina/solicitacoes", label: "Solicitações", icon: Inbox };
const AGENDA: NavItem = { href: "/app/oficina/agenda", label: "Agenda", icon: CalendarClock };
const ORDERS: NavItem = { href: "/app/oficina/os", label: "Ordens de serviço", short: "Serviços", icon: ClipboardList };
const CLIENTS: NavItem = { href: "/app/oficina/clientes", label: "Clientes", icon: Contact };
const WORKSHOP: NavGroup[] = [
  { title: "Dia a dia", items: [DESK, REQUESTS, AGENDA, ORDERS, { href: "/app/oficina/conversas", label: "Conversas", icon: MessageSquare }] },
  { title: "Relacionamento", items: [CLIENTS, { href: "/app/oficina/garantias", label: "Garantias", icon: ShieldPlus }] },
  { title: "Negócio", items: [
    { href: "/app/oficina/servicos", label: "Serviços e preços", icon: Tags }, { href: "/app/oficina/relatorios", label: "Relatórios", icon: ChartColumn },
    { href: "/app/oficina/equipe", label: "Equipe", icon: UserCog }, { href: "/app/oficina/perfil", label: "Dados da oficina", icon: Building },
  ] },
];
const ACCOUNT: NavItem[] = [
  { href: "/app/conta", label: "Conta e membros", icon: Users },
  { href: "/app/assinatura", label: "Assinatura", icon: CreditCard },
  { href: "/app/configuracoes", label: "Configurações", icon: Settings },
];

/**
 * Navegação do app: cabeçalho transparente, menu flutuante embaixo (o mesmo no celular e no computador)
 * e o mapa completo, que se abre a partir do menu.
 */
export function AppNav({ orgName, planName, unread, isStaff, workshopName, signOutAction, vehicles, canLog }: {
  orgName: string; planName: string; unread: number; isStaff: boolean; workshopName: string | null; signOutAction: () => Promise<void>; vehicles: PaletteVehicle[]; canLog: boolean;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const map = useRef<HTMLDivElement>(null), more = useRef<HTMLButtonElement>(null), account = useRef<HTMLDivElement>(null);
  useDialogFocus(open, map, { onClose: () => setOpen(false), opener: more });
  const active = ({ href, exact }: NavItem) => (exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`) || (href === "/app/garagem" && pathname.startsWith("/app/veiculos")));
  // Com barra no fim: "/app/oficinas" é a busca do proprietário, não o painel da oficina.
  const inWorkshop = (pathname === "/app/oficina" || pathname.startsWith("/app/oficina/")) && !!workshopName;
  const leave = () => { setOpen(false); account.current?.hidePopover(); };
  const count = unread > 99 ? "99+" : unread;
  const extra: NavItem[] = [...(!workshopName ? [{ href: "/app/oficina/cadastro", label: "Cadastrar minha oficina", icon: Store }] : []), ...(isStaff ? [{ href: "/admin", label: "EasyCARe Admin", icon: ShieldCheck }] : [])];

  const dock = inWorkshop ? [DESK, AGENDA, ORDERS, REQUESTS, CLIENTS] : [HOME, GARAGE_ITEM, MAINTENANCE, BOOKINGS, HISTORY];
  // No celular cabem dois de cada lado do registro. O resto fica no mapa.
  const phone = inWorkshop ? 3 : 2;
  const inMore = !dock.some(active);
  const cell = "relative flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-2xl px-1 text-[13px] font-medium transition-colors sm:px-3 lg:min-h-12 lg:flex-row lg:gap-2 lg:px-4 lg:text-[15px]";
  const tone = (on: boolean) => (on ? "font-semibold text-white" : "text-[#a5b9ce] hover:text-white");
  const mark = <span aria-hidden className="dock-on absolute inset-1 rounded-xl bg-[#7cc4f526]" />;
  const tab = (i: NavItem, n: number) => {
    const on = active(i), Icon = i.icon;
    return (
      <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined} className={`${cell} ${tone(on)} ${n >= phone ? "max-lg:hidden" : ""}`}>
        {on && mark}<Icon className="relative size-[21px] lg:size-[18px]" aria-hidden /><span className="relative whitespace-nowrap">{i.short ?? i.label}</span>
      </Link>
    );
  };
  const plus = "mx-1 grid size-14 shrink-0 place-items-center self-center rounded-2xl bg-[#2ec4b6] text-[#07111f] transition duration-200 hover:bg-[#54dccf] active:scale-90 lg:flex lg:h-12 lg:w-auto lg:gap-2 lg:px-5 lg:text-[15px] lg:font-semibold";

  const mapItem = (i: NavItem) => {
    const on = active(i), Icon = i.icon;
    return (
      <li key={i.href}>
        <Link href={i.href} onClick={leave} aria-current={on ? "page" : undefined}
          className={`group flex min-h-12 items-center gap-3 rounded-xl px-2 text-[19px] font-medium transition-[padding,color] duration-300 [font-stretch:88%] hover:pl-4 lg:text-[24px] ${on ? "text-[#2ec4b6]" : "text-[#eef6fd]"}`}>
          <Icon className="size-5 shrink-0 text-[#7cc4f5]" aria-hidden /><span>{i.label}</span>
          {i === ALERTS && unread > 0 && <span className="num rounded-md bg-[#2ec4b6] px-1.5 text-[14px] font-semibold text-[#07111f]">{count}</span>}
        </Link>
      </li>
    );
  };
  const areas = workshopName && (
    <div className="grid w-full max-w-xs grid-cols-2 gap-1 rounded-xl bg-white/[0.07] p-1" role="group" aria-label="Área do app">
      {[["/app", "Garagem", !inWorkshop], ["/app/oficina", "Oficina", inWorkshop]].map(([href, label, on]) => (
        <Link key={String(href)} href={String(href)} onClick={leave} aria-current={on ? "true" : undefined}
          className={`flex min-h-11 items-center justify-center rounded-[10px] text-[15px] transition-colors ${on ? "bg-[#2ec4b6] font-semibold text-[#07111f]" : "text-[#c8d8e8] hover:text-white"}`}>{label}</Link>
      ))}
    </div>
  );
  const exit = (
    <form action={signOutAction} onSubmit={clearDrafts}>
      <button className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-[15px] text-[#c8d8e8] hover:bg-white/[0.08] hover:text-white"><LogOut className="size-[18px]" aria-hidden /> Sair</button>
    </form>
  );
  const small = (i: NavItem) => {
    const Icon = i.icon;
    return <li key={i.href}><Link href={i.href} onClick={leave} aria-current={active(i) ? "page" : undefined} className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] text-[#c8d8e8] hover:bg-white/[0.08] hover:text-white aria-[current=page]:font-semibold aria-[current=page]:text-white"><Icon className="size-[18px] shrink-0" aria-hidden />{i.label}</Link></li>;
  };

  return (
    <>
      <header className="no-print sticky top-0 z-30 bg-[linear-gradient(var(--color-surface)_55%,transparent)]">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-1 px-4 sm:px-6 lg:gap-3 lg:px-8">
          <Link href="/app" className="mr-auto inline-flex min-h-11 items-center"><Logo /></Link>
          <div className="max-lg:hidden"><CommandPalette vehicles={vehicles} hasWorkshop={!!workshopName} /></div>
          <div className="lg:hidden"><CommandPalette vehicles={vehicles} hasWorkshop={!!workshopName} variant="icon" /></div>
          <Link href="/app/notificacoes" aria-label={unread > 0 ? `Ver alertas, ${unread} não lidos` : "Ver alertas"} className="relative grid size-11 place-items-center rounded-xl text-ink transition-colors hover:bg-slate-100">
            <Bell className="size-[21px]" aria-hidden />
            {unread > 0 && <span aria-hidden className="num absolute top-0.5 right-0 min-w-5 rounded-md bg-accent-500 px-1 text-center text-[13px] leading-5 font-semibold text-brand-950">{count}</span>}
          </Link>
          <button type="button" popoverTarget="menu-conta" aria-label={`${orgName}, plano ${planName}. Menu da conta`} className="grid size-11 place-items-center rounded-xl max-lg:hidden">
            <span aria-hidden className="grid size-9 place-items-center rounded-[10px] bg-brand-600 text-lg font-semibold text-white dark:bg-[#7cc4f5] dark:text-[#07111f]">{orgName.trim().charAt(0).toUpperCase() || "E"}</span>
          </button>
          <div ref={account} id="menu-conta" popover="auto" className="fixed inset-auto top-[62px] right-[max(32px,calc(50vw-588px))] m-0 w-72 rounded-2xl bg-[#12243c] p-2 text-white shadow-[inset_0_1px_#7cc4f540,0_24px_60px_-16px_rgba(0,0,0,.7)]">
            <p className="px-3 pt-2 pb-1"><span className="block truncate font-semibold">{orgName}</span><span className="block text-[14px] text-[#a5b9ce]">Plano {planName}</span></p>
            <ul>{[...ACCOUNT, ...extra].map(small)}</ul>
            <div className="my-2"><ThemeSwitch /></div>{exit}
          </div>
        </div>
      </header>

      <nav aria-label="Atalhos" className={`dock no-print fixed bottom-[max(10px,env(safe-area-inset-bottom))] left-1/2 z-30 grid w-[calc(100%-20px)] max-w-md -translate-x-1/2 rounded-[20px] bg-[#12243c] p-1 lg:flex lg:w-max lg:max-w-none ${inWorkshop || canLog ? "grid-cols-[1fr_1fr_auto_1fr_1fr]" : "grid-cols-4"}`}>
        {dock.slice(0, 2).map(tab)}
        {/* No computador o registro vai para o fim da fila, logo antes de "Mais". */}
        <span className="contents lg:order-2">
          {inWorkshop
            ? <Link href="/app/oficina/os/nova" aria-label="Nova OS" className={`${plus} lg:order-2`}><Plus className="size-6 lg:size-[18px]" aria-hidden /><span aria-hidden className="max-lg:hidden">Nova OS</span></Link>
            : canLog && <button type="button" onClick={() => openQuick()} aria-haspopup="dialog" aria-label="Novo registro" className={`${plus} lg:order-2`}><Plus className="size-6 lg:size-[18px]" aria-hidden /><span aria-hidden className="max-lg:hidden">Registrar</span></button>}
        </span>
        {dock.slice(2).map((i, n) => tab(i, n + 2))}
        {!inWorkshop && <Link href="/app/notificacoes" aria-current={pathname === "/app/notificacoes" ? "page" : undefined} className={`${cell} ${tone(pathname === "/app/notificacoes")} lg:hidden`}>
          {pathname === "/app/notificacoes" && mark}<Bell className="relative size-[21px]" aria-hidden /><span className="relative">Alertas</span></Link>}
        <button ref={more} type="button" onClick={() => setOpen(true)} aria-expanded={open} aria-haspopup="dialog" className={`${cell} ${tone(inMore && pathname !== "/app/notificacoes")} lg:order-3`}>
          {inMore && pathname !== "/app/notificacoes" && mark}<LayoutGrid className="relative size-[21px] lg:size-[18px]" aria-hidden /><span className="relative">Mais</span>
        </button>
      </nav>

      {open && (
        <div ref={map} role="dialog" aria-modal="true" aria-label="Menu completo" className="no-print fixed inset-0 z-40 animate-[map-in_.5s_var(--ease-out-soft)_both] overflow-y-auto overscroll-contain bg-[radial-gradient(90%_70%_at_50%_100%,#16345c_0,#07111f_70%)] text-white">
          <nav aria-label="Menu principal" className="mx-auto flex min-h-full max-w-[1240px] flex-col px-4 pt-3 pb-10 sm:px-6 lg:px-8">
            <div className="flex items-center gap-4">
              <button type="button" onClick={() => setOpen(false)} className="order-2 ml-auto grid size-11 place-items-center rounded-xl text-white hover:bg-white/10" aria-label="Fechar menu"><X className="size-6" /></button>
              <Link href="/app" onClick={leave} className="inline-flex min-h-11 items-center"><Logo light /></Link>
            </div>
            <div className="mt-4">{areas}</div>
            {inWorkshop && <p className="mt-4 text-[17px] font-semibold">{workshopName}</p>}
            <div className="stagger mt-6 grid gap-x-10 gap-y-7 sm:grid-cols-2 lg:mt-12 lg:grid-cols-4">
              {(inWorkshop ? WORKSHOP : GARAGE).map((g) => <div key={g.title}><p className="px-2 pb-1 text-[15px] text-[#a5b9ce]">{g.title}</p><ul>{g.items.map(mapItem)}</ul></div>)}
              <div><p className="truncate px-2 pb-1 text-[15px] text-[#a5b9ce]">{orgName}, plano {planName}</p>
                <ul>{[...ACCOUNT, ...extra].map(mapItem)}</ul><div className="my-3 max-w-xs"><ThemeSwitch /></div>{exit}</div>
            </div>
          </nav>
        </div>
      )}
    </>
  );
}
