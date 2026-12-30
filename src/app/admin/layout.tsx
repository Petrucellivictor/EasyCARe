import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { Logo } from "@/components/brand/Logo";
import { ThemeSwitch } from "@/components/theme/ThemeSwitch";
import { PLATFORM_ROLE_LABEL } from "@/lib/labels";
import type { PlatformRole } from "@/lib/types";

const NAV: { href: string; label: string; roles: PlatformRole[] }[] = [
  { href: "/admin", label: "Visão geral", roles: ["admin", "finance", "support", "moderator"] },
  { href: "/admin/usuarios", label: "Usuários", roles: ["admin", "support"] },
  { href: "/admin/assinaturas", label: "Assinaturas", roles: ["admin", "finance", "support"] },
  { href: "/admin/planos", label: "Planos e preços", roles: ["admin", "finance"] },
  { href: "/admin/oficinas", label: "Oficinas", roles: ["admin", "support"] },
  { href: "/admin/moderacao", label: "Moderação", roles: ["admin", "moderator", "support"] },
  { href: "/admin/classificados", label: "Classificados", roles: ["admin", "moderator"] },
  { href: "/admin/notificacoes", label: "Notificações", roles: ["admin", "support"] },
  { href: "/admin/relatorios", label: "Relatórios", roles: ["admin", "finance"] },
  { href: "/admin/catalogo", label: "Catálogo", roles: ["admin"] },
  { href: "/admin/veiculos", label: "Base de veículos", roles: ["admin"] },
  { href: "/admin/intervalos", label: "Intervalos técnicos", roles: ["admin"] },
  { href: "/admin/auditoria", label: "Auditoria", roles: ["admin"] },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireStaff(["admin", "finance", "support", "moderator"]);
  const role = ctx.profile?.platform_role ?? "user";
  const nav = NAV.filter((n) => role === "super_admin" || n.roles.includes(role));
  return (
    <div className="min-h-dvh">
      <header className="border-b border-white/10 bg-rail text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
          <Link href="/admin" className="flex items-center gap-2"><Logo light /><span className="rounded-md bg-[#2ec4b6] text-[#0e1a2b] px-1.5 py-0.5 text-[11px] font-semibold">ADMIN</span></Link>
          <span className="ml-auto text-sm text-white/60">{ctx.profile?.full_name} · {PLATFORM_ROLE_LABEL[role]}</span>
          <div className="w-60"><ThemeSwitch /></div>
          <Link href="/app" className="text-sm font-semibold text-white/75 hover:text-white">Voltar ao app</Link>
        </div>
        <nav className="mx-auto max-w-6xl overflow-x-auto px-4 sm:px-6" aria-label="Menu do admin">
          <ul className="flex min-w-max gap-1 pb-2 text-sm">
            {nav.map((n) => <li key={n.href}><Link href={n.href} className="inline-flex min-h-10 items-center rounded-[10px] px-3 text-white/70 transition-colors hover:bg-white/[0.07] hover:text-white">{n.label}</Link></li>)}
          </ul>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
