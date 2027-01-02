import { requireStaff } from "@/lib/auth";
import { AdminNav } from "@/components/app/AdminNav";
import { PLATFORM_ROLE_LABEL } from "@/lib/labels";
import type { PlatformRole } from "@/lib/types";

// `roles` vazio: só o super administrador.
const NAV: { title: string | null; items: { href: string; label: string; roles: PlatformRole[] }[] }[] = [
  { title: null, items: [{ href: "/admin", label: "Visão geral", roles: ["admin", "finance", "support", "moderator"] }] },
  { title: "Operação", items: [
    { href: "/admin/oficinas", label: "Oficinas", roles: ["admin", "support"] },
    { href: "/admin/moderacao", label: "Moderação", roles: ["admin", "moderator", "support"] },
    { href: "/admin/classificados", label: "Classificados", roles: ["admin", "moderator"] },
    { href: "/admin/usuarios", label: "Usuários", roles: ["admin", "support"] },
    { href: "/admin/notificacoes", label: "Notificações", roles: ["admin", "support"] },
  ] },
  { title: "Negócio", items: [
    { href: "/admin/assinaturas", label: "Assinaturas", roles: ["admin", "finance", "support"] },
    { href: "/admin/planos", label: "Planos e preços", roles: ["admin", "finance"] },
    { href: "/admin/relatorios", label: "Relatórios", roles: ["admin", "finance"] },
  ] },
  { title: "Dados técnicos", items: [
    { href: "/admin/catalogo", label: "Catálogo", roles: ["admin"] },
    { href: "/admin/veiculos", label: "Base de veículos", roles: ["admin"] },
    { href: "/admin/intervalos", label: "Intervalos técnicos", roles: ["admin"] },
  ] },
  { title: "Controle", items: [
    { href: "/admin/auditoria", label: "Auditoria", roles: ["admin"] },
    { href: "/admin/configuracao", label: "Configuração", roles: [] },
  ] },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireStaff(["admin", "finance", "support", "moderator"]);
  const role = ctx.profile?.platform_role ?? "user";
  const groups = NAV.map((g) => ({ title: g.title, items: g.items.filter((n) => role === "super_admin" || n.roles.includes(role)).map(({ href, label }) => ({ href, label })) }))
    .filter((g) => g.items.length > 0);
  return (
    <div className="min-h-dvh">
      <AdminNav groups={groups} person={ctx.profile?.full_name ?? "Equipe"} role={PLATFORM_ROLE_LABEL[role]} />
      <main className="lg:pl-64"><div className="mx-auto max-w-[1240px] px-4 pt-6 pb-12 sm:px-6 lg:px-8 lg:py-8">{children}</div></main>
    </div>
  );
}
