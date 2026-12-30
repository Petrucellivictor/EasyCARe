"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ScrollNav } from "@/components/ui/ScrollNav";

export function AdminNav({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname();
  const active = items.find((i) => (i.href === "/admin" ? path === i.href : path === i.href || path.startsWith(`${i.href}/`)))?.href;
  return (
    <ScrollNav label="Menu do admin" activeKey={path} className="mx-auto max-w-6xl px-4 sm:px-6">
      <ul className="flex min-w-max gap-1 pb-2 lg:min-w-0 lg:flex-wrap lg:gap-0.5 text-sm">
        {items.map((i) => (
          <li key={i.href}><Link href={i.href} aria-current={active === i.href ? "page" : undefined}
            className={`inline-flex min-h-11 items-center rounded-[10px] px-3 whitespace-nowrap transition-colors ${active === i.href ? "bg-[#2ec4b6]/[0.16] font-semibold text-white" : "text-white/70 hover:bg-white/[0.07] hover:text-white"}`}>{i.label}</Link></li>
        ))}
      </ul>
    </ScrollNav>
  );
}
