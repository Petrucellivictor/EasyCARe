import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { Logo } from "@/components/brand/Logo";

const NAV = [
  { href: "/admin", label: "Visão geral" },
  { href: "/admin/planos", label: "Planos e preços" },
  { href: "/admin/oficinas", label: "Oficinas" },
  { href: "/admin/catalogo", label: "Catálogo" },
  { href: "/admin/veiculos", label: "Base de veículos" },
  { href: "/admin/intervalos", label: "Intervalos técnicos" },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireStaff(["admin", "finance", "support", "moderator"]);
  return (
    <div className="min-h-dvh">
      <header className="border-b border-white/10 bg-brand-950 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-6 px-4 py-3 sm:px-6">
          <Link href="/admin" className="flex items-center gap-2"><Logo light /><span className="rounded bg-accent-600 px-1.5 text-[10px] font-semibold">ADMIN</span></Link>
          <nav className="flex flex-wrap gap-4 text-sm text-white/70">{NAV.map((n) => <Link key={n.href} href={n.href} className="hover:text-white">{n.label}</Link>)}</nav>
          <span className="ml-auto text-xs text-white/60">{ctx.profile?.full_name} · {ctx.profile?.platform_role}</span>
          <Link href="/app" className="text-sm text-white/70 hover:text-white">Voltar ao app</Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
