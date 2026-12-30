import { canManage, getContext } from "@/lib/auth";
import { FleetNav } from "@/components/fleet/FleetNav";

export default async function FleetLayout({ children }: { children: React.ReactNode }) {
  const { role } = await getContext();
  const admin = role === "owner" || role === "admin";
  const items = [
    { href: "/app/frota", label: "Painel" },
    ...(canManage(role) ? [{ href: "/app/frota/motoristas", label: "Motoristas" }] : []),
    ...(admin ? [{ href: "/app/frota/auditoria", label: "Auditoria" }, { href: "/app/frota/integracoes", label: "Integrações" }] : []),
  ];
  return <>{items.length > 1 && <FleetNav items={items} />}{children}</>;
}
