"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  LayoutDashboard, Warehouse, Wrench, ScrollText, ChartColumn, Bell, CreditCard, Settings, ShieldCheck, Menu, X, LogOut,
  MapPin, CalendarClock, Users, Store, ClipboardList, Contact, Tags, UserCog, Building, type LucideIcon,
} from "lucide-react";
import { Logo } from "@/components/brand/Logo";

type NavItem = { href: string; label: string; icon: LucideIcon; exact?: boolean };
const NAV: NavItem[] = [
  { href: "/app", label: "Início", icon: LayoutDashboard, exact: true },
  { href: "/app/garagem", label: "Minha garagem", icon: Warehouse },
  { href: "/app/manutencoes", label: "Manutenções", icon: Wrench },
  { href: "/app/historico", label: "Histórico", icon: ScrollText },
  { href: "/app/oficinas", label: "Encontrar oficinas", icon: MapPin },
  { href: "/app/agendamentos", label: "Agendamentos e OS", icon: CalendarClock },
  { href: "/app/relatorios", label: "Relatórios", icon: ChartColumn },
  { href: "/app/notificacoes", label: "Notificações", icon: Bell },
  { href: "/app/conta", label: "Conta e membros", icon: Users },
  { href: "/app/assinatura", label: "Assinatura", icon: CreditCard },
  { href: "/app/configuracoes", label: "Configurações", icon: Settings },
];
const WORKSHOP_NAV: NavItem[] = [
  { href: "/app/oficina", label: "Painel da oficina", icon: Store, exact: true },
  { href: "/app/oficina/agenda", label: "Agenda", icon: CalendarClock },
  { href: "/app/oficina/os", label: "Ordens de serviço", icon: ClipboardList },
  { href: "/app/oficina/clientes", label: "Clientes", icon: Contact },
  { href: "/app/oficina/servicos", label: "Serviços e preços", icon: Tags },
  { href: "/app/oficina/equipe", label: "Equipe", icon: UserCog },
  { href: "/app/oficina/perfil", label: "Dados da oficina", icon: Building },
];

export function Sidebar({ orgName, planName, unread, isStaff, workshopName, signOutAction }: {
  orgName: string; planName: string; unread: number; isStaff: boolean; workshopName: string | null; signOutAction: () => Promise<void>;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const active = (href: string, exact?: boolean) => (exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`) || (href === "/app/garagem" && pathname.startsWith("/app/veiculos")));

  const item = ({ href, label, icon: Icon, exact }: NavItem) => {
    const isActive = active(href, exact);
    return (
      <li key={href}>
        <Link href={href} onClick={() => setOpen(false)} aria-current={isActive ? "page" : undefined}
          className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm transition-colors ${isActive ? "bg-white/10 font-medium text-white" : "text-white/70 hover:bg-white/5 hover:text-white"}`}>
          <Icon className={`size-[18px] ${isActive ? "text-brand-300" : ""}`} aria-hidden />
          <span className="flex-1">{label}</span>
          {href === "/app/notificacoes" && unread > 0 && (
            <span className="num rounded-full bg-accent-600 px-1.5 text-[11px] font-semibold text-white">{unread > 99 ? "99+" : unread}</span>
          )}
        </Link>
      </li>
    );
  };

  const nav = (
    <nav className="flex h-full flex-col overflow-hidden" aria-label="Menu principal">
      <div className="px-5 pt-5 pb-6"><Link href="/app" onClick={() => setOpen(false)}><Logo light /></Link></div>
      <Link href="/app/conta" onClick={() => setOpen(false)} className="mx-3 mb-4 block rounded-xl bg-white/5 px-3 py-2.5 ring-1 ring-white/10 hover:bg-white/10" title="Trocar de conta ou gerenciar membros">
        <div className="truncate text-sm font-medium text-white">{orgName}</div>
        <div className="text-xs text-white/60">Plano {planName} · trocar conta</div>
      </Link>
      <ul className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-3">
        {NAV.map(item)}
        <li role="presentation" className="truncate px-3 pt-4 pb-1 text-[11px] font-semibold uppercase tracking-wider text-white/40">{workshopName ?? "Para oficinas"}</li>
        {workshopName ? WORKSHOP_NAV.map(item) : item({ href: "/app/oficina/cadastro", label: "Cadastrar minha oficina", icon: Store })}
        {isStaff && (
          <li className="pt-3">
            <Link href="/admin" className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm text-white/70 hover:bg-white/5 hover:text-white">
              <ShieldCheck className="size-[18px]" aria-hidden /> EasyCARe Admin
            </Link>
          </li>
        )}
      </ul>
      <form action={signOutAction} className="p-3">
        <button className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm text-white/60 hover:bg-white/5 hover:text-white">
          <LogOut className="size-[18px]" aria-hidden /> Sair
        </button>
      </form>
    </nav>
  );

  return (
    <>
      <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between border-b border-white/10 bg-brand-950 px-4 lg:hidden">
        <Link href="/app"><Logo light /></Link>
        <button onClick={() => setOpen(true)} className="grid size-11 place-items-center rounded-xl text-white" aria-label="Abrir menu" aria-expanded={open}>
          <Menu className="size-5" />
        </button>
      </header>
      <aside className="no-print fixed inset-y-0 left-0 z-20 hidden w-64 bg-brand-950 lg:block">{nav}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-72 animate-fade-up bg-brand-950">
            <button onClick={() => setOpen(false)} className="absolute top-3 right-3 grid size-11 place-items-center text-white" aria-label="Fechar menu"><X className="size-5" /></button>
            {nav}
          </div>
        </div>
      )}
    </>
  );
}
