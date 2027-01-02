"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft, Bell, BookOpen, CarFront, ChartColumn, ChevronsUpDown, CreditCard, Gauge, Menu, Ruler, ScrollText, Settings, ShieldCheck, Store, Tag, Tags, Users, X, type LucideIcon,
} from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { ThemeSwitch } from "@/components/theme/ThemeSwitch";
import { useDialogFocus } from "@/components/ui/useDialogFocus";

export interface AdminNavGroup { title: string | null; items: { href: string; label: string }[] }

const ICON: Record<string, LucideIcon> = {
  "/admin": Gauge, "/admin/oficinas": Store, "/admin/moderacao": ShieldCheck, "/admin/classificados": Tag, "/admin/usuarios": Users, "/admin/notificacoes": Bell,
  "/admin/assinaturas": CreditCard, "/admin/planos": Tags, "/admin/relatorios": ChartColumn, "/admin/catalogo": BookOpen, "/admin/veiculos": CarFront,
  "/admin/intervalos": Ruler, "/admin/auditoria": ScrollText, "/admin/configuracao": Settings,
};

/** Barra lateral do admin em telas largas; no celular, cabeçalho com o botão que abre o mesmo menu em janela. */
export function AdminNav({ groups, person, role }: { groups: AdminNavGroup[]; person: string; role: string }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const drawer = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  useDialogFocus(open, drawer, { onClose: () => setOpen(false), opener });
  // Com a janela aberta, a página de trás não rola.
  useEffect(() => {
    if (!open) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = before; };
  }, [open]);
  const active = (href: string) => path === href || (href !== "/admin" && path.startsWith(`${href}/`));
  const current = groups.flatMap((g) => g.items).find((i) => active(i.href))?.label ?? "Admin";

  const brand = (
    <Link href="/admin" onClick={() => setOpen(false)} className="inline-flex min-h-11 items-center gap-2">
      <Logo light /><span className="rounded-md bg-[#2ec4b6] px-1.5 text-[13px] leading-5 font-semibold text-[#0e1a2b]">Admin</span>
    </Link>
  );
  const back = (
    <Link href="/app" className="flex min-h-11 items-center gap-3 rounded-[10px] px-3 text-[15px] text-white/75 hover:bg-white/[0.08] hover:text-white lg:pointer-fine:min-h-9">
      <ArrowLeft className="size-[18px]" aria-hidden /> Voltar ao app
    </Link>
  );
  const menu = (phone: boolean) => (
    <nav aria-label="Menu do admin" className="flex h-full flex-col overflow-hidden text-white">
      <div className="px-5 pt-4 pb-1">{brand}</div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4 [scrollbar-color:rgba(255,255,255,.25)_transparent] [scrollbar-width:thin]">
        {groups.map((g) => (
          <div key={g.title ?? "inicio"} className="pt-3">
            {g.title && <p className="px-3 pb-1 text-[13px] text-white/60">{g.title}</p>}
            <ul className="space-y-0.5">
              {g.items.map(({ href, label }) => {
                const on = active(href);
                const Icon = ICON[href] ?? Gauge;
                return (
                  <li key={href}>
                    <Link href={href} onClick={() => setOpen(false)} aria-current={on ? "page" : undefined}
                      className={`flex min-h-11 items-center gap-3 rounded-[10px] px-3 text-[15px] transition-colors lg:pointer-fine:min-h-9 ${on ? "bg-[#7cc4f5]/20 font-semibold text-white" : "text-white/75 hover:bg-white/[0.08] hover:text-white"}`}>
                      <Icon className="size-[18px] shrink-0" aria-hidden /> {label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      <div className="shrink-0 border-t border-white/10 p-3">
        {back}
        {phone ? <div className="mt-2"><ThemeSwitch /><p className="mt-3 truncate px-3 text-[13px] text-white/65">{person}, {role}</p></div> : (
          <>
            <button type="button" popoverTarget="menu-admin" aria-label={`Tema. Você entrou como ${person}, ${role}`} className="mt-1 flex min-h-12 w-full items-center gap-3 rounded-[10px] px-3 text-left transition-colors hover:bg-white/[0.08]">
              <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{person}</span><span className="block truncate text-[13px] text-white/65">{role}</span></span>
              <ChevronsUpDown className="size-4 shrink-0 text-white/60" aria-hidden />
            </button>
            <div id="menu-admin" popover="auto" className="fixed inset-auto bottom-[76px] left-3 m-0 w-72 rounded-xl border border-white/15 bg-[#14233b] p-3 text-white shadow-[0_24px_60px_-16px_rgba(0,0,0,.7)]"><p className="mb-2 text-[15px] font-semibold">Tema</p><ThemeSwitch /></div>
          </>
        )}
      </div>
    </nav>
  );

  return (
    <>
      <aside className="no-print fixed inset-y-0 left-0 z-20 hidden w-64 bg-rail lg:block">{menu(false)}</aside>
      <header className="no-print sticky top-0 z-30 flex h-16 items-center gap-3 bg-rail px-4 text-white sm:px-6 lg:hidden">
        {brand}
        <button ref={opener} type="button" onClick={() => setOpen(true)} aria-expanded={open} aria-haspopup="dialog" aria-label={`Abrir o menu do admin. Você está em ${current}`}
          className="ml-auto inline-flex min-h-11 min-w-0 items-center gap-2 rounded-[10px] px-3 text-[15px] font-semibold ring-1 ring-white/20 ring-inset hover:bg-white/10">
          <span className="truncate">{current}</span><Menu className="size-5 shrink-0" aria-hidden />
        </button>
      </header>
      {open && (
        <div ref={drawer} className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu completo">
          <div className="absolute inset-0 bg-[#070d18]/60" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-[min(320px,88vw)] animate-[drawer-in_.28s_var(--ease-out-soft)_both] bg-rail">
            <button type="button" onClick={() => setOpen(false)} className="absolute top-4 right-3 z-10 grid size-11 place-items-center rounded-[10px] text-white hover:bg-white/10" aria-label="Fechar menu"><X className="size-5" aria-hidden /></button>
            {menu(true)}
          </div>
        </div>
      )}
    </>
  );
}
