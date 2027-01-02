"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, Plus } from "lucide-react";
import { buttonClass } from "@/components/ui/primitives";
import { CommandPalette, type PaletteVehicle } from "./CommandPalette";
import { openQuick } from "./quick-event";

/** Barra do topo em telas largas: busca, alertas e a ação principal da área em que a pessoa está. */
export function TopBar({ vehicles, hasWorkshop, unread, canLog }: { vehicles: PaletteVehicle[]; hasWorkshop: boolean; unread: number; canLog: boolean }) {
  const pathname = usePathname();
  const inWorkshop = hasWorkshop && (pathname === "/app/oficina" || pathname.startsWith("/app/oficina/"));
  return (
    <div className="hidden h-16 items-center gap-3 border-b border-slate-200 bg-panel px-8 lg:flex">
      <CommandPalette vehicles={vehicles} hasWorkshop={hasWorkshop} />
      <Link href="/app/notificacoes" aria-label={unread > 0 ? `Ver alertas, ${unread} não lidos` : "Ver alertas"} className="relative ml-auto grid size-11 place-items-center rounded-[10px] text-slate-700 hover:bg-slate-100 hover:text-ink">
        <Bell className="size-5" aria-hidden />
        {unread > 0 && <span aria-hidden className="absolute top-2.5 right-2.5 size-2.5 rounded-full border-2 border-panel bg-accent-500" />}
      </Link>
      {inWorkshop
        ? <Link href="/app/oficina/os/nova" className={buttonClass("primary")}><Plus className="size-4" aria-hidden /> Nova OS</Link>
        : canLog && <button type="button" aria-haspopup="dialog" onClick={() => openQuick()} className={buttonClass("primary")}><Plus className="size-4" aria-hidden /> Novo registro</button>}
    </div>
  );
}
