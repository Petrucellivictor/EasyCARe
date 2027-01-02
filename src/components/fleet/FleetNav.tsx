"use client";
import { usePathname } from "next/navigation";
import { Tabs } from "@/components/ui/Tabs";

export function FleetNav({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname();
  const active = items.find((i) => (i.href === "/app/frota" ? path === i.href : path.startsWith(i.href)))?.href ?? "";
  return <Tabs label="Seções da frota" active={active} items={items.map((i) => ({ key: i.href, ...i }))} />;
}
