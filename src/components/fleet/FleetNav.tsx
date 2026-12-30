"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ScrollNav } from "@/components/ui/ScrollNav";

export function FleetNav({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <ScrollNav label="Seções da frota" activeKey={path} className="-mx-4 mb-7 px-4 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-1 rounded-[14px] bg-slate-100 p-1">
        {items.map((i) => {
          const active = i.href === "/app/frota" ? path === i.href : path.startsWith(i.href);
          return (
            <li key={i.href} className="flex-1 sm:flex-none">
              <Link href={i.href} aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-11 w-full items-center justify-center rounded-[10px] px-4 text-sm font-medium transition-[background-color,color,box-shadow] duration-200 ${active ? "bg-panel text-ink shadow-sm ring-1 ring-slate-200" : "text-slate-500 hover:text-ink"}`}>{i.label}</Link>
            </li>
          );
        })}
      </ul>
    </ScrollNav>
  );
}
